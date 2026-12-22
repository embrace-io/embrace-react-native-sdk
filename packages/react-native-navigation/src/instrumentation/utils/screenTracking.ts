/**
 * Decides which React Navigation changes are reported to the native SDK as screens, and with what navigation
 * start, from the container's `__unsafe_action__` and `state` events.
 *
 * - The navigation start is the time the action was dispatched, captured in JS with `Date.now()`.
 * - A return (a back action, or a focused route that was focused before and is still in the state, such as a tab
 *   visited earlier) is reported with no navigation start, and so is the first route at launch.
 * - One `state` event is one report, for the focused leaf route, however many nested navigators changed.
 */

const BACK_ACTIONS = new Set(["GO_BACK", "POP", "POP_TO_TOP"]);

interface DispatchedAction {
  type: string;
  time: number;
}

interface NavigationStateLike {
  routes?: ReadonlyArray<{key?: string; state?: NavigationStateLike}>;
}

interface FocusedRoute {
  key?: string;
  name: string;
}

interface ScreenReport {
  name: string;
  navigationStartMs: number | null;
}

const collectRouteKeys = (
  state: NavigationStateLike | undefined,
  keys: Set<string> = new Set(),
): Set<string> => {
  for (const route of state?.routes ?? []) {
    if (route.key) {
      keys.add(route.key);
    }
    collectRouteKeys(route.state, keys);
  }
  return keys;
};

const createScreenTracker = (now: () => number = Date.now) => {
  let pendingAction: DispatchedAction | null = null;
  let currentKey: string | null = null;
  let currentName: string | null = null;
  // Leaf routes reported so far that are still in the navigation state. A route that left the state and comes
  // back gets a new key, so pruning loses nothing
  let focusedKeys = new Set<string>();

  const onAction = (actionType: string | undefined, noop?: boolean) => {
    if (!actionType || noop) {
      return;
    }
    pendingAction = {type: actionType, time: now()};
  };

  const onState = (
    route: FocusedRoute,
    state: NavigationStateLike | undefined,
  ): ScreenReport | null => {
    const action = pendingAction;
    pendingAction = null;

    const routeId = route.key ?? route.name;
    const isLaunch = currentKey === null;
    if (!isLaunch && routeId === currentKey && route.name === currentName) {
      // The state changed without the focused screen changing, such as new params
      return null;
    }

    const stateKeys = collectRouteKeys(state);
    const isReturn =
      (action !== null && BACK_ACTIONS.has(action.type)) ||
      focusedKeys.has(routeId);

    focusedKeys = new Set([...focusedKeys].filter(key => stateKeys.has(key)));
    focusedKeys.add(routeId);
    currentKey = routeId;
    currentName = route.name;

    if (isLaunch || isReturn) {
      return {name: route.name, navigationStartMs: null};
    }
    // A forward change with no dispatched action (state set from outside a dispatch) falls back to now
    return {name: route.name, navigationStartMs: action?.time ?? now()};
  };

  const reset = () => {
    pendingAction = null;
    currentKey = null;
    currentName = null;
    focusedKeys = new Set();
  };

  return {onAction, onState, reset};
};

export {createScreenTracker, collectRouteKeys, BACK_ACTIONS};
export type {ScreenReport, NavigationStateLike, FocusedRoute};
