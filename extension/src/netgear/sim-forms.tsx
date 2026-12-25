import { Action, ActionPanel, Form, Toast, useNavigation } from "@raycast/api";
import {
  changePin,
  ConnectAfterUnlockError,
  ignoreWhileRunning,
  unblockSim,
  unlockAndConnect,
} from "./flows";
import { describeNetgearError } from "./errors";
import { pinStore, withAdmin } from "./session";

// One SIM submit at a time: a second one could spend another PIN attempt.
const submitOnce = ignoreWhileRunning();

export function EnterPinForm({ onDone }: { onDone: () => void }) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { pin: string; remember: boolean }) {
    await submitOnce(() =>
      withAdmin(
        "Unlock SIM",
        // A Locked SIM hides its ICCID — the PIN is saved under the ICCID
        // the router reports once unlocked.
        (client, onProgress) =>
          unlockAndConnect({
            client,
            pin: values.pin,
            pinStore,
            remember: values.remember,
            onProgress,
            onUnlocked: () => {
              onDone();
              pop();
            },
          }),
        {
          successTitle: "SIM unlocked",
          selfHeal: true,
          onError: (error, toast) => {
            if (!(error instanceof ConnectAfterUnlockError)) return false;
            toast.style = Toast.Style.Failure;
            toast.title = "SIM unlocked, but connecting failed";
            toast.message = describeNetgearError(error.reason);
            return true;
          },
        },
      ),
    );
  }

  return (
    <Form
      navigationTitle="Enter SIM PIN"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.PasswordField
        id="pin"
        title="SIM PIN"
        placeholder="4-8 digits"
        autoFocus
      />
      <Form.Checkbox
        id="remember"
        label="Remember for this SIM"
        defaultValue={true}
      />
      <Form.Description text="Stored in macOS Keychain per SIM (by ICCID), never in the extension's config." />
    </Form>
  );
}

export function UnblockPukForm({ onDone }: { onDone: () => void }) {
  const { pop } = useNavigation();

  async function handleSubmit(values: {
    puk: string;
    newPin: string;
    remember: boolean;
  }) {
    await submitOnce(() =>
      withAdmin(
        "Unblock SIM",
        async (client, onProgress) => {
          await unblockSim({ client, pinStore, onProgress, ...values });
          onDone();
          pop();
        },
        { successTitle: "SIM unblocked", selfHeal: true },
      ),
    );
  }

  return (
    <Form
      navigationTitle="Unblock SIM With PUK"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.PasswordField
        id="puk"
        title="PUK"
        placeholder="8 digits"
        autoFocus
      />
      <Form.PasswordField
        id="newPin"
        title="New SIM PIN"
        placeholder="4-8 digits"
      />
      <Form.Checkbox
        id="remember"
        label="Remember new PIN for this SIM"
        defaultValue={true}
      />
    </Form>
  );
}

export function ChangePinForm({
  iccid,
  onDone,
}: {
  iccid: string;
  onDone: () => void;
}) {
  const { pop } = useNavigation();

  async function handleSubmit(values: {
    oldPin: string;
    newPin: string;
    remember: boolean;
  }) {
    await submitOnce(() =>
      withAdmin(
        "Change SIM PIN",
        async (client) => {
          await changePin({ client, iccid, pinStore, ...values });
          onDone();
          pop();
        },
        { successTitle: "PIN changed" },
      ),
    );
  }

  return (
    <Form
      navigationTitle="Change SIM PIN"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.PasswordField id="oldPin" title="Current PIN" autoFocus />
      <Form.PasswordField id="newPin" title="New PIN" />
      <Form.Checkbox
        id="remember"
        label="Remember for this SIM"
        defaultValue={true}
      />
    </Form>
  );
}

export function SimPinLockForm({
  enable,
  onDone,
}: {
  enable: boolean;
  onDone: () => void;
}) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { pin: string }) {
    await submitOnce(() =>
      withAdmin(
        enable ? "Enable SIM PIN Lock" : "Disable SIM PIN Lock",
        async (client) => {
          await client.setSimPinLock({ enabled: enable, pin: values.pin });
          onDone();
          pop();
        },
        { successTitle: enable ? "PIN lock enabled" : "PIN lock disabled" },
      ),
    );
  }

  return (
    <Form
      navigationTitle={enable ? "Enable SIM PIN Lock" : "Disable SIM PIN Lock"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.PasswordField id="pin" title="SIM PIN" autoFocus />
    </Form>
  );
}
