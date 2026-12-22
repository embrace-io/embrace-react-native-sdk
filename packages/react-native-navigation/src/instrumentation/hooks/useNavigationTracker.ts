import {ForwardedRef, useEffect, useMemo, useRef} from "react";

import {spanCreator, spanEnd} from "../utils/spanFactory";
import {
  createScreenTracker,
  NavigationStateLike,
} from "../utils/screenTracking";
import {reportScreenStart, reportScreenStop} from "../utils/screenReporter";
import {TracerRef} from "../utils/hooks/useTracerRef";
import useSpanRef from "../utils/hooks/useSpanRef";
import useConsole from "../utils/hooks/useConsole";
import {INavigationContainer, TrackerConfig} from "../types/navigation";

import useAppStateListener from "./useAppStateListener";

export type NavRef = INavigationContainer;

interface ActionEventData {
  action?: {type?: string};
  noop?: boolean;
}

interface StateEventData {
  state?: NavigationStateLike;
}

const useNavigationTracker = (
  ref: ForwardedRef<NavRef>,
  tracer: TracerRef,
  config?: TrackerConfig,
) => {
  const navigationElRef = useMemo(() => {
    const isMutableRef = ref !== null && typeof ref !== "function";
    return isMutableRef ? ref?.current : undefined;
  }, [ref]);

  const {attributes: customAttributes, debug} = config ?? {};
  const console = useRef(useConsole(!!debug));

  const span = useSpanRef();
  const view = useRef<string | null>(null);
  const screenTracker = useRef(createScreenTracker());

  /**
   * Native Navigation Span Factory
   */
  const initNavigationSpan = useMemo(
    () => spanCreator(tracer, span, view, console.current, customAttributes),
    [customAttributes, span, tracer],
  );

  /**
   * Registering the Navigation 'state' Listener
   * to start and end spans depending on the navigation lifecycle
   */
  useEffect(() => {
    if (!navigationElRef) {
      console.current.warn(
        "[Embrace] Navigation ref is not available. Make sure this is properly configured.",
      );

      return;
    }

    if (navigationElRef) {
      navigationElRef.addListener("state", event => {
        const currentRoute = navigationElRef.getCurrentRoute();
        const {name: routeName} = currentRoute ?? {};

        if (!routeName) {
          console.current.warn(
            "[Embrace] Navigation route name is not available. Make sure this is properly configured.",
          );

          // do nothing in case for some reason there is no route
          return;
        }

        initNavigationSpan(routeName);

        const screen = screenTracker.current.onState(
          {key: currentRoute?.key, name: routeName},
          (event?.data as StateEventData | undefined)?.state,
        );
        if (screen) {
          reportScreenStart(screen.name, screen.navigationStartMs);
        }
      });

      // Fires when an action is dispatched, before the state changes, so its time is the navigation start
      navigationElRef.addListener("__unsafe_action__", event => {
        const data = event?.data as ActionEventData | undefined;
        screenTracker.current.onAction(data?.action?.type, data?.noop);
      });
    }
  }, [navigationElRef, initNavigationSpan]);

  /**
   * Start and end spans depending on the app state changes
   */
  useAppStateListener(tracer, span, view, customAttributes);

  /**
   * Ending the final span depending on the app lifecycle
   */
  useEffect(
    () => () => {
      // making sure the final span is ended when the app is unmounted
      spanEnd(span, undefined, true);
      reportScreenStop();
      screenTracker.current.reset();
    },
    [span],
  );
};

export default useNavigationTracker;
