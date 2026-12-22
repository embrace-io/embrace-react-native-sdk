import {
  collectRouteKeys,
  createScreenTracker,
} from "../instrumentation/utils/screenTracking";

const tabsState = (...keys: string[]) => ({
  routes: keys.map(key => ({key})),
});

describe("createScreenTracker", () => {
  let clock: number;
  const now = () => clock;

  beforeEach(() => {
    clock = 1000;
  });

  it("reports the first route at launch with no navigation start", () => {
    const tracker = createScreenTracker(now);

    expect(
      tracker.onState({key: "home-1", name: "home"}, tabsState("home-1")),
    ).toEqual({name: "home", navigationStartMs: null});
  });

  it("reports a forward navigation with the dispatch time", () => {
    const tracker = createScreenTracker(now);
    tracker.onState({key: "home-1", name: "home"}, tabsState("home-1"));

    clock = 2000;
    tracker.onAction("NAVIGATE");
    clock = 2150;

    expect(
      tracker.onState(
        {key: "details-1", name: "details"},
        tabsState("home-1", "details-1"),
      ),
    ).toEqual({name: "details", navigationStartMs: 2000});
  });

  it.each(["GO_BACK", "POP", "POP_TO_TOP"])(
    "reports a %s as a return",
    actionType => {
      const tracker = createScreenTracker(now);
      const stack = tabsState("home-1", "a-1", "b-1");
      tracker.onState({key: "home-1", name: "home"}, tabsState("home-1"));
      tracker.onAction("PUSH");
      tracker.onState({key: "a-1", name: "a"}, tabsState("home-1", "a-1"));
      tracker.onAction("PUSH");
      tracker.onState({key: "b-1", name: "b"}, stack);

      tracker.onAction(actionType);
      // POP_TO_TOP lands on a route never focused here, so only the action type makes it a return
      expect(
        tracker.onState({key: "c-1", name: "c"}, tabsState("home-1", "c-1")),
      ).toEqual({name: "c", navigationStartMs: null});
    },
  );

  it("reports a first tab visit as forward and a revisited tab as a return", () => {
    const tracker = createScreenTracker(now);
    const tabs = tabsState("log-1", "span-1", "user-1");
    tracker.onState({key: "log-1", name: "log"}, tabs);

    clock = 2000;
    tracker.onAction("JUMP_TO");
    expect(tracker.onState({key: "span-1", name: "span"}, tabs)).toEqual({
      name: "span",
      navigationStartMs: 2000,
    });

    clock = 3000;
    tracker.onAction("JUMP_TO");
    expect(tracker.onState({key: "log-1", name: "log"}, tabs)).toEqual({
      name: "log",
      navigationStartMs: null,
    });

    clock = 4000;
    tracker.onAction("JUMP_TO");
    expect(tracker.onState({key: "user-1", name: "user"}, tabs)).toEqual({
      name: "user",
      navigationStartMs: 4000,
    });
  });

  it("reports a nested navigator change once, for the leaf", () => {
    const tracker = createScreenTracker(now);
    const nested = (leafKey: string) => ({
      routes: [
        {key: "tabs-1", state: {routes: [{key: "feed-1"}, {key: leafKey}]}},
      ],
    });
    tracker.onState({key: "feed-1", name: "feed"}, nested("feed-1"));

    clock = 2000;
    tracker.onAction("NAVIGATE");
    const reports = [
      tracker.onState({key: "profile-1", name: "profile"}, nested("profile-1")),
    ];

    expect(reports).toEqual([{name: "profile", navigationStartMs: 2000}]);
  });

  it("does not report a state change that keeps the focused route", () => {
    const tracker = createScreenTracker(now);
    tracker.onState({key: "home-1", name: "home"}, tabsState("home-1"));

    tracker.onAction("SET_PARAMS");
    expect(
      tracker.onState({key: "home-1", name: "home"}, tabsState("home-1")),
    ).toBeNull();
  });

  it("treats a route that left the state and came back as new", () => {
    const tracker = createScreenTracker(now);
    tracker.onState({key: "home-1", name: "home"}, tabsState("home-1"));
    tracker.onAction("PUSH");
    tracker.onState({key: "a-1", name: "a"}, tabsState("home-1", "a-1"));
    tracker.onAction("GO_BACK");
    tracker.onState({key: "home-1", name: "home"}, tabsState("home-1"));

    clock = 5000;
    tracker.onAction("PUSH");
    expect(
      tracker.onState({key: "a-2", name: "a"}, tabsState("home-1", "a-2")),
    ).toEqual({name: "a", navigationStartMs: 5000});
  });

  it("ignores a no-op action and falls back to now for a forward change without one", () => {
    const tracker = createScreenTracker(now);
    tracker.onState({key: "home-1", name: "home"}, tabsState("home-1"));

    clock = 2000;
    tracker.onAction("NAVIGATE", true);
    clock = 2500;
    expect(
      tracker.onState({key: "a-1", name: "a"}, tabsState("home-1", "a-1")),
    ).toEqual({name: "a", navigationStartMs: 2500});
  });

  it("reports the next route as a launch after a reset", () => {
    const tracker = createScreenTracker(now);
    tracker.onState({key: "home-1", name: "home"}, tabsState("home-1"));
    tracker.reset();

    tracker.onAction("NAVIGATE");
    expect(
      tracker.onState({key: "a-1", name: "a"}, tabsState("home-1", "a-1")),
    ).toEqual({name: "a", navigationStartMs: null});
  });
});

describe("collectRouteKeys", () => {
  it("collects keys from nested navigators", () => {
    expect([
      ...collectRouteKeys({
        routes: [{key: "a", state: {routes: [{key: "b"}, {}]}}, {key: "c"}],
      }),
    ]).toEqual(["a", "b", "c"]);
  });

  it("handles a missing state", () => {
    expect(collectRouteKeys(undefined).size).toBe(0);
  });
});
