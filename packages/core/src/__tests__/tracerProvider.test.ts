import {
  Attributes,
  context,
  SpanContext,
  SpanKind,
  SpanStatusCode,
  Link,
  trace,
  Span,
  ROOT_CONTEXT,
} from "@opentelemetry/api";

import {EmbraceNativeTracerProvider} from "../tracerProvider/EmbraceNativeTracerProvider";
import {
  SpanContextSyncBehaviour,
  EmbraceNativeSpan,
  startView,
  endAsFailed,
  asParent,
  recordCompletedSpan,
} from "../tracerProvider";

const mockSetupTracer = jest.fn();
const mockStartSpan = jest.fn();
const mockSetAttributes = jest.fn();
const mockAddEvent = jest.fn();
const mockAddLinks = jest.fn();
const mockSetStatus = jest.fn();
const mockUpdateName = jest.fn();
const mockEndSpan = jest.fn();
const mockClearCompletedSpans = jest.fn();

const mockAppStateListener = jest.fn();

jest.mock("react-native", () => ({
  AppState: {
    addEventListener: (type: string, listener: () => void) =>
      mockAppStateListener(type, listener),
  },
  Platform: {
    OS: "ios",
  },
}));

jest.mock("../tracerProvider/TracerProviderModule", () => ({
  TracerProviderModule: {
    setupTracer: (name: string, version?: string, schemaUrl?: string) =>
      mockSetupTracer(name, version, schemaUrl),
    startSpan: (
      tracerName: string,
      tracerVersion: string,
      tracerSchemaUrl: string,
      id: string,
      name: string,
      kind: string,
      time: number,
      attributes: Attributes,
      links: Link[],
      parentID: string,
    ) =>
      mockStartSpan(
        tracerName,
        tracerVersion,
        tracerSchemaUrl,
        id,
        name,
        kind,
        time,
        attributes,
        links,
        parentID,
      ),
    setAttributes: (id: string, attributes: Attributes) =>
      mockSetAttributes(id, attributes),
    addEvent: (
      id: string,
      name: string,
      attributes: Attributes,
      time: number,
    ) => mockAddEvent(id, name, attributes, time),
    addLinks: (id: string, links: Link[]) => mockAddLinks(id, links),
    setStatus: (id: string, status: {code: string; message?: string}) =>
      mockSetStatus(id, status),
    updateName: (id: string, name: string) => mockUpdateName(id, name),
    endSpan: (id: string, time: number) => mockEndSpan(id, time),
    clearCompletedSpans: () => mockClearCompletedSpans(),
  },
}));

describe("Embrace Native Tracer Provider", () => {
  // Spans that are given no time, or an invalid one, are stamped with Date.now() in JS
  const NOW = 1765987200000;

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.spyOn(Date, "now").mockReturnValue(NOW);

    mockStartSpan.mockReturnValue(
      Promise.resolve({
        traceId: "",
        spanId: "",
        traceFlags: 0,
      }),
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    trace.disable();
    context.disable();
  });

  const getEmptySpan = (): Span =>
    new EmbraceNativeSpan("", "", "", "return_empty");

  const getTestTracer = ({
    name = "test",
    version = "v1",
    tracerOptions,
    spanContextSyncBehaviour,
  }: {
    name?: string;
    version?: string;
    tracerOptions?: {schemaUrl?: string};
    spanContextSyncBehaviour?: SpanContextSyncBehaviour;
  }) =>
    new EmbraceNativeTracerProvider(spanContextSyncBehaviour).getTracer(
      name,
      version,
      tracerOptions,
    );

  it("should allow getting a tracer", () => {
    getTestTracer({name: "some-tracer", version: "v17"});
    expect(mockSetupTracer).toHaveBeenCalledWith("some-tracer", "v17", "");
  });

  it("should allow starting a span", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (span as EmbraceNativeSpan).nativeID(),
      "my-span",
      "",
      NOW,
      {},
      [],
      "",
    );
  });

  it("should allow starting a span with options", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span", {
      kind: SpanKind.CONSUMER,
      startTime: 1718409600000,
      attributes: {
        "my-attr-1": "hello",
        "my-attr-2": true,
        "my-attr-3": ["foo", "bar"],
        "my-attr-4": 55,
      },
      links: [
        {
          context: {
            traceId: "t1",
            spanId: "s1",
            traceFlags: 0,
          },
          attributes: {
            "my-link-attr-1": "hello",
          },
          droppedAttributesCount: 0,
        },
      ],
    });

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (span as EmbraceNativeSpan).nativeID(),
      "my-span",
      "CONSUMER",
      1718409600000,
      {
        "my-attr-1": "hello",
        "my-attr-2": true,
        "my-attr-3": ["foo", "bar"],
        "my-attr-4": 55,
      },
      [
        {
          context: {
            traceId: "t1",
            spanId: "s1",
            traceFlags: 0,
          },
          attributes: {
            "my-link-attr-1": "hello",
          },
          droppedAttributesCount: 0,
        },
      ],
      "",
    );
  });

  it("should allow starting a span with a parent", () => {
    const tracer = getTestTracer({});
    const parent = tracer.startSpan("my-parent-span");
    const parentContext = trace.setSpan(context.active(), parent);
    mockStartSpan.mockClear();

    const child = tracer.startSpan("my-child-span", {}, parentContext);

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      (parent as EmbraceNativeSpan).nativeID(),
    );
  });

  it("should not start a span with a parent when root is set", () => {
    const tracer = getTestTracer({});
    const parent = tracer.startSpan("my-parent-span");
    const parentContext = trace.setSpan(context.active(), parent);
    mockStartSpan.mockClear();

    const child = tracer.startSpan(
      "my-child-span",
      {root: true},
      parentContext,
    );

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      "",
    );
  });

  it("should allow starting an active span", () => {
    const tracer = getTestTracer({});
    let child = getEmptySpan();
    let parentNativeID: string = "";
    tracer.startActiveSpan("my-active-span", () => {
      expect(mockStartSpan).toHaveBeenCalledWith(
        "test",
        "v1",
        "",
        expect.any(String),
        "my-active-span",
        "",
        NOW,
        {},
        [],
        "",
      );
      parentNativeID = mockStartSpan.mock.calls[0][3];
      mockStartSpan.mockClear();
      child = tracer.startSpan("my-child-span");
    });

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      parentNativeID,
    );
  });

  it("should allow starting an active span with options", () => {
    const tracer = getTestTracer({});
    let child = getEmptySpan();
    let parentNativeID: string = "";
    tracer.startActiveSpan("my-active-span", {kind: SpanKind.CLIENT}, () => {
      expect(mockStartSpan).toHaveBeenCalledWith(
        "test",
        "v1",
        "",
        expect.any(String),
        "my-active-span",
        "CLIENT",
        NOW,
        {},
        [],
        "",
      );
      parentNativeID = mockStartSpan.mock.calls[0][3];
      mockStartSpan.mockClear();
      child = tracer.startSpan("my-child-span");
    });

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      parentNativeID,
    );
  });

  it("should allow starting an active span with children overriding their parent", () => {
    const tracer = getTestTracer({});
    const parent = tracer.startSpan("my-parent-span");
    const parentContext = trace.setSpan(context.active(), parent);
    mockStartSpan.mockClear();

    let child = getEmptySpan();
    tracer.startActiveSpan("my-active-span", {kind: SpanKind.CLIENT}, () => {
      expect(mockStartSpan).toHaveBeenCalledWith(
        "test",
        "v1",
        "",
        expect.any(String),
        "my-active-span",
        "CLIENT",
        NOW,
        {},
        [],
        "",
      );

      mockStartSpan.mockClear();
      child = tracer.startSpan("my-child-span", {}, parentContext);
    });

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      (parent as EmbraceNativeSpan).nativeID(),
    );
  });

  it("should return the span context when it's already available", async () => {
    const tracer = getTestTracer({});
    const expectedSpanContext = {
      traceId: "t1",
      spanId: "s1",
      traceFlags: 0,
    };
    mockStartSpan.mockReturnValue(Promise.resolve(expectedSpanContext));

    const span = tracer.startSpan("my-span");

    // pause to allow the promise for creating the span to resolve
    await Promise.resolve();

    expect(span.spanContext()).toEqual(expectedSpanContext);
  });

  it("should return an empty span context when it is not yet available", () => {
    // Returning empty is the default behaviour
    const tracer = getTestTracer({});
    mockStartSpan.mockReturnValue(new Promise<SpanContext>(() => {}));

    const span = tracer.startSpan("my-span");
    expect(span.spanContext().spanId).toEqual("");
    expect(span.spanContext().traceId).toEqual("");
  });

  it("should optionally throw an error when attempting to get a pending span context", () => {
    const tracer = getTestTracer({spanContextSyncBehaviour: "throw"});
    mockStartSpan.mockReturnValue(new Promise<SpanContext>(() => {}));

    const span = tracer.startSpan("my-span");

    expect(() => span.spanContext()).toThrow(Error);
  });

  it("should allow getting the span context asynchronously", async () => {
    const tracer = getTestTracer({});
    const expectedSpanContext = {
      traceId: "t1",
      spanId: "s1",
      traceFlags: 0,
    };
    mockStartSpan.mockReturnValue(Promise.resolve(expectedSpanContext));

    const span = tracer.startSpan("my-span");

    expect(await (span as EmbraceNativeSpan).spanContextAsync()).toEqual({
      traceId: "t1",
      spanId: "s1",
      traceFlags: 0,
    });
  });

  it("should allow setting attributes on a span", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.setAttribute("my-attr", "val1");

    expect(mockSetAttributes).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      {
        "my-attr": "val1",
      },
    );

    mockSetAttributes.mockClear();
    span.setAttributes({
      "my-attr": "val1",
      "my-other-attr": "val2",
    });

    expect(mockSetAttributes).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      {
        "my-attr": "val1",
        "my-other-attr": "val2",
      },
    );
  });

  it("should allow adding an event to a span", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.addEvent("my-event");

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "my-event",
      {},
      NOW,
    );
  });

  it("should allow adding an event to a span with attributes", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.addEvent("my-event", {"my-attr": "val1"});

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "my-event",
      {"my-attr": "val1"},
      NOW,
    );
  });

  it("should allow adding an event to a span with a timestamp", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.addEvent("my-event", new Date(Date.UTC(2019, 5, 15, 0, 0, 0, 0)));

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "my-event",
      {},
      1560556800000,
    );
  });

  it("should allow adding an event to a span with attributes and a timestamp", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.addEvent("my-event", {"my-attr": "val1"}, 1590556800000);

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "my-event",
      {"my-attr": "val1"},
      1590556800000,
    );
  });

  it("should allow adding an event to a span without attributes and a timestamp as the 3rd argument", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.addEvent("my-event", undefined, 1590556800033);

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "my-event",
      {},
      1590556800033,
    );
  });

  it("should defer to the 3rd argument when both are set as timestamp when adding an event", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.addEvent("my-event", 1590556800022, 1590556800033);

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "my-event",
      {},
      1590556800033,
    );
  });

  it("should allow setting links on a span", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    const link1 = {
      context: {
        traceId: "t1",
        spanId: "s1",
        traceFlags: 0,
      },
      attributes: {
        "my-link-attr-1": "hello",
      },
      droppedAttributesCount: 0,
    };

    span.addLink(link1);

    expect(mockAddLinks).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      [link1],
    );

    mockAddLinks.mockClear();
    const link2 = {
      context: {
        traceId: "t2",
        spanId: "s2",
        traceFlags: 0,
      },
      attributes: {
        "my-link-attr-2": "bye",
      },
      droppedAttributesCount: 0,
    };
    span.addLinks([link2]);

    expect(mockAddLinks).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      [link2],
    );
  });

  it("should allow setting a span's status", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.setStatus({code: SpanStatusCode.ERROR});
    expect(mockSetStatus).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      {
        code: "ERROR",
      },
    );
  });

  it("should allow updating a span's name", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.updateName("new-name");
    expect(mockUpdateName).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "new-name",
    );
  });

  it("should allow recording an exception on the span", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.recordException({message: "error", name: "error-name"});

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "exception",
      {"exception.message": "error", "exception.type": "error-name"},
      NOW,
    );
  });

  it("should allow recording an exception on the span with a code and stack trace", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.recordException({
      message: "error",
      name: "error-name",
      code: "error-code",
      stack: "error-stack-trace",
    });

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "exception",
      {
        "exception.message": "error",
        "exception.type": "error-code",
        "exception.stacktrace": "error-stack-trace",
      },
      NOW,
    );
  });

  it("should allow recording an exception on the span with a time", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.recordException("error", new Date(Date.UTC(2024, 5, 15, 0, 0, 0)));

    expect(mockAddEvent).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      "exception",
      {"exception.message": "error"},
      1718409600000,
    );
  });

  it("should allow ending a span", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");

    expect(span.isRecording()).toBe(true);

    span.end();

    expect(mockEndSpan).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      NOW,
    );
    expect(span.isRecording()).toBe(false);

    // No update operations should go through after the span is ended
    span.setAttributes({
      "my-attr": "val1",
      "my-other-attr": "val2",
    });
    span.addEvent("my-event");
    span.addLinks([
      {
        context: {
          traceId: "t1",
          spanId: "s1",
          traceFlags: 0,
        },
        attributes: {
          "my-link-attr-1": "hi",
        },
        droppedAttributesCount: 0,
      },
    ]);
    span.setStatus({code: SpanStatusCode.ERROR});
    span.updateName("new-name");
    span.recordException({message: "error"});
    mockEndSpan.mockClear();
    span.end();

    expect(mockSetAttributes).not.toHaveBeenCalled();
    expect(mockAddEvent).not.toHaveBeenCalled();
    expect(mockAddLinks).not.toHaveBeenCalled();
    expect(mockSetStatus).not.toHaveBeenCalled();
    expect(mockUpdateName).not.toHaveBeenCalled();
    expect(mockEndSpan).not.toHaveBeenCalled();
  });

  it("should allow ending a span with a time", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    span.end([1600556800, 200000000]);

    expect(mockEndSpan).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      1600556800200,
    );
  });

  it("should allow getting a tracer with a schemaUrl", () => {
    const tracer = getTestTracer({
      name: "test",
      version: "v1",
      tracerOptions: {
        schemaUrl: "s1",
      },
    });
    expect(mockSetupTracer).toHaveBeenCalledWith("test", "v1", "s1");

    const span = tracer.startSpan("my-span");

    // Schema URL should be included to uniquely identify tracer and spans
    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "s1",
      (span as EmbraceNativeSpan).nativeID(),
      "my-span",
      "",
      NOW,
      {},
      [],
      "",
    );
  });

  it("should allow setting a parent that already ended", () => {
    const tracer = getTestTracer({});
    const parent = tracer.startSpan("my-parent-span");
    const parentContext = trace.setSpan(context.active(), parent);
    parent.end();
    mockStartSpan.mockClear();

    const child = tracer.startSpan("my-child-span", {}, parentContext);

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      (parent as EmbraceNativeSpan).nativeID(),
    );
  });

  it("should clear completed spans when the app state changes", () => {
    getTestTracer({});
    expect(mockAppStateListener).toHaveBeenCalled();
    expect(mockAppStateListener.mock.calls[0][0]).toBe("change");

    // Should only be called after the app state change handler was triggered
    expect(mockClearCompletedSpans).not.toHaveBeenCalled();
    mockAppStateListener.mock.calls[0][1]();
    expect(mockClearCompletedSpans).toHaveBeenCalled();
  });

  it("should provide a convenience function for starting a span representing a view", () => {
    const tracer = getTestTracer({});

    const span = startView(tracer, "my-view");

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (span as EmbraceNativeSpan).nativeID(),
      "emb-screen-view",
      "",
      NOW,
      {
        "view.name": "my-view",
        "emb.type": "ux.view",
      },
      [],
      "",
    );

    span.end();
    expect(mockEndSpan).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      NOW,
    );
  });

  it("should provide a convenience function for ending a span as failed", () => {
    const tracer = getTestTracer({});
    const span = tracer.startSpan("my-span");
    endAsFailed(span);

    expect(mockSetStatus).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      {
        code: "ERROR",
      },
    );
    expect(mockEndSpan).toHaveBeenCalledWith(
      (span as EmbraceNativeSpan).nativeID(),
      NOW,
    );
  });

  it("should provide a convenience function for using a span as a parent", () => {
    const tracer = getTestTracer({});

    const parentSpan = tracer.startSpan("the-parent");
    mockStartSpan.mockClear();

    const child = tracer.startSpan("the-child", {}, asParent(parentSpan));

    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "the-child",
      "",
      NOW,
      {},
      [],
      (parentSpan as EmbraceNativeSpan).nativeID(),
    );
  });

  it("should provide a convenience function for recording a completed span", () => {
    const tracer = getTestTracer({});
    const parentSpan = tracer.startSpan("the-parent");
    mockStartSpan.mockClear();

    recordCompletedSpan(tracer, "completed-span", {
      kind: SpanKind.CONSUMER,
      startTime: 1718409600000,
      attributes: {
        "my-attr-1": "hello",
      },
      parent: parentSpan,
      endTime: 1718409600099,
      events: [
        {
          name: "completed-span-event-1",
          attributes: {"event-attr": "bar"},
          timeStamp: 1718409600011,
        },
        {
          name: "completed-span-event-2",
        },
      ],
      status: {code: SpanStatusCode.ERROR},
    });
    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      expect.any(String),
      "completed-span",
      "CONSUMER",
      1718409600000,
      {
        "my-attr-1": "hello",
      },
      [],
      (parentSpan as EmbraceNativeSpan).nativeID(),
    );
    const spanNativeID = mockStartSpan.mock.lastCall[3];
    expect(mockAddEvent).toHaveBeenCalledTimes(2);
    expect(mockAddEvent).toHaveBeenCalledWith(
      spanNativeID,
      "completed-span-event-1",
      {"event-attr": "bar"},
      1718409600011,
    );
    expect(mockAddEvent).toHaveBeenCalledWith(
      spanNativeID,
      "completed-span-event-2",
      {},
      NOW,
    );
    expect(mockSetStatus).toHaveBeenCalledWith(spanNativeID, {
      code: "ERROR",
    });
    expect(mockEndSpan).toHaveBeenCalledWith(spanNativeID, 1718409600099);
  });

  it("should provide a convenience function for recording a completed span without options", () => {
    const tracer = getTestTracer({});

    recordCompletedSpan(tracer, "completed-span");
    expect(mockStartSpan).toHaveBeenCalledWith(
      "test",
      "v1",
      "",
      expect.any(String),
      "completed-span",
      "",
      NOW,
      {},
      [],
      "",
    );
    expect(mockAddEvent).not.toHaveBeenCalled();
    expect(mockSetStatus).not.toHaveBeenCalled();
    expect(mockEndSpan).toHaveBeenCalledWith(expect.any(String), NOW);
  });

  it("should reuse the tracer for the same name, version and schemaUrl", () => {
    const provider = new EmbraceNativeTracerProvider();
    const tracer = provider.getTracer("tracer", "v1", {schemaUrl: "s1"});

    expect(provider.getTracer("tracer", "v1", {schemaUrl: "s1"})).toBe(tracer);
    expect(mockSetupTracer).toHaveBeenCalledTimes(1);
  });

  it("should set up a separate tracer when the version or schemaUrl differs", () => {
    const provider = new EmbraceNativeTracerProvider();
    const tracer = provider.getTracer("tracer", "v1");

    expect(provider.getTracer("tracer", "v2")).not.toBe(tracer);
    expect(provider.getTracer("tracer", "v1", {schemaUrl: "s1"})).not.toBe(
      tracer,
    );
    expect(mockSetupTracer).toHaveBeenCalledTimes(3);
  });

  it("should share one context stack across a provider's tracers", () => {
    const provider = new EmbraceNativeTracerProvider();
    const tracer1 = provider.getTracer("tracer-1");
    const tracer2 = provider.getTracer("tracer-2");
    let parentNativeID = "";
    let child = getEmptySpan();

    tracer1.startActiveSpan("my-active-span", span => {
      parentNativeID = (span as EmbraceNativeSpan).nativeID();
      child = tracer2.startSpan("my-child-span");
    });

    expect(mockStartSpan).toHaveBeenLastCalledWith(
      "tracer-2",
      "",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      parentNativeID,
    );
  });

  it("should treat a non-Embrace parent span as no parent", () => {
    const tracer = getTestTracer({});
    const parentContext = trace.setSpan(
      ROOT_CONTEXT,
      trace.wrapSpanContext({
        traceId: "a".repeat(32),
        spanId: "b".repeat(16),
        traceFlags: 1,
      }),
    );
    let child = getEmptySpan();

    expect(() => {
      child = tracer.startSpan("my-child-span", {}, parentContext);
    }).not.toThrow();

    expect(mockStartSpan).toHaveBeenLastCalledWith(
      "test",
      "v1",
      "",
      (child as EmbraceNativeSpan).nativeID(),
      "my-child-span",
      "",
      NOW,
      {},
      [],
      "",
    );
  });

  it("should not touch the OTel globals when constructed directly", () => {
    const setGlobalContextManager = jest.spyOn(
      context,
      "setGlobalContextManager",
    );
    const setGlobalTracerProvider = jest.spyOn(
      trace,
      "setGlobalTracerProvider",
    );

    new EmbraceNativeTracerProvider().getTracer("test").startSpan("my-span");

    expect(setGlobalContextManager).not.toHaveBeenCalled();
    expect(setGlobalTracerProvider).not.toHaveBeenCalled();
  });

  it("should not collide on native span IDs when multiple tracer providers and tracers are instantiated", () => {
    const provider1 = new EmbraceNativeTracerProvider();
    const tracer1 = provider1.getTracer("tracer", "v1");
    const tracer2 = provider1.getTracer("tracer", "v1");
    const provider2 = new EmbraceNativeTracerProvider();
    const tracer3 = provider2.getTracer("tracer", "v1");
    const tracer4 = provider2.getTracer("tracer", "v2");
    const seenIDs = new Set();
    [
      tracer1.startSpan("span1-tracer-1"),
      tracer1.startSpan("span2-tracer-1"),
      tracer2.startSpan("span3-tracer-2"),
      tracer3.startSpan("span4-tracer-3"),
      tracer4.startSpan("span5-tracer-4"),
      tracer4.startSpan("span6-tracer-4"),
    ].forEach(span => {
      const nativeID = (span as EmbraceNativeSpan).nativeID();
      expect(seenIDs.has(nativeID)).toBe(false);
      seenIDs.add(nativeID);
    });
  });
});
