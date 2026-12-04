import * as React from "react";
import {useRef} from "react";
import {Navigation} from "react-native-navigation";
import {EmbraceNativeNavigationTracker} from "@embrace-io/react-native-navigation";

type Props = {
  children?: React.ReactNode;
};

// Uses the tracer provider registered by initialize (see ./embrace)
const EmbraceWixTestHarness = ({children}: Props) => {
  const nativeNavigationRef = useRef(Navigation.events());

  return (
    <EmbraceNativeNavigationTracker
      ref={nativeNavigationRef}
      screenAttributes={{
        "test.attr": 98765,
        package: "wix/react-native-navigation",
      }}>
      {children}
    </EmbraceNativeNavigationTracker>
  );
};

export {EmbraceWixTestHarness};
