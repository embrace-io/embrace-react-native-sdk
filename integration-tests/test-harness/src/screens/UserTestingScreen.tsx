import * as React from "react";
import {Platform, View, Text} from "react-native";
import {useCallback} from "react";
import {styles} from "../helpers/styles";
import TestButton from "../components/TestButton";
import {
  setUserIdentifier,
  clearUserIdentifier,
  addUserPersona,
  clearUserPersona,
  clearAllUserPersonas,
  addUserSessionProperty,
  removeUserSessionProperty,
  getDeviceId,
  getCurrentUserSessionId,
  getLastRunEndState,
} from "@embrace-io/react-native";

// Workaround for appium issue with Text components on iOS - if an accessibilityLabel 
// is set, element.getText() returns the accessibilityLabel rather than the actual content,
// so we use testID on iOS and accessibilityLabel on Android
const testId = (id: string) => Platform.OS === "android" ? {accessibilityLabel: id} : {testID: id}

const UserTestingScreen = () => {
  const setUserProperties = useCallback(async () => {
    try {
      await setUserIdentifier("user-identifier");
      await addUserPersona("persona1");
    } catch (e) {
      console.log("failed to set user properties");
    }
  }, []);

  const clearUserProperties = useCallback(async () => {
    try {
      await clearUserIdentifier();
      await clearUserPersona("persona1");
    } catch (e) {
      console.log("failed to clear user properties");
    }
  }, []);

  const clearPersonas = useCallback(async () => {
    try {
      await addUserPersona("all-personas1");
      await addUserPersona("all-personas2");
      await clearAllUserPersonas();
    } catch (e) {
      console.log("failed to clear user personas");
    }
  }, []);

  const setSessionProperties = useCallback(async () => {
    try {
      await addUserSessionProperty("my-property", "foo-bar");
      await addUserSessionProperty(
        "my-permanent-property",
        "foo-bar-permanent",
        "permanent",
      );
      await addUserSessionProperty(
        "my-process-property",
        "foo-bar-process",
        "process",
      );
    } catch (e) {
      console.log("failed to set session properties");
    }
  }, []);

  const clearSessionProperties = useCallback(async () => {
    try {
      await removeUserSessionProperty("my-property");
      await removeUserSessionProperty("my-permanent-property");
      await removeUserSessionProperty("my-process-property");
    } catch (e) {
      console.log("failed to clear session properties");
    }
  }, []);

  const [metadata, setMetadata] = React.useState({
    deviceId: "",
    sessionId: "",
    lastRunEndState: "",
  });

  const getMetadata = useCallback(async () => {
    try {
      setMetadata({
        deviceId: await getDeviceId(),
        sessionId: await getCurrentUserSessionId(),
        lastRunEndState: await getLastRunEndState(),
      });
    } catch (e) {
      console.log("failed to get metadata from the SDK");
    }
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.section}>
        <Text style={styles.title}>User Properties</Text>
        <TestButton onPress={setUserProperties} title="Set User Properties" />
        <TestButton onPress={clearUserProperties} title="Clear User Properties" />
        <TestButton onPress={clearPersonas} title="Clear All User Personas" />
      </View>
      <View style={styles.section}>
        <Text style={styles.title}>Session Properties</Text>
        <TestButton onPress={setSessionProperties} title="Set Session Properties" />
        <TestButton
          onPress={clearSessionProperties}
          title="Clear Session Properties"
        />
      </View>
      <View style={styles.section}>
        <Text style={styles.title}>Retrieval</Text>
        <TestButton onPress={getMetadata} title="Retrieve Metadata" />
        {/* These getters return values in-app rather than sending a payload, so render them
            for Appium to read. */}
        <Text style={styles.text} {...testId("metadata-device-id")}>
          {metadata.deviceId}
        </Text>
        <Text style={styles.text} {...testId("metadata-session-id")}>
          {metadata.sessionId}
        </Text>
        <Text style={styles.text} {...testId("metadata-last-run-end-state")}>
          {metadata.lastRunEndState}
        </Text>
      </View>
    </View>
  );
};

export {UserTestingScreen};
