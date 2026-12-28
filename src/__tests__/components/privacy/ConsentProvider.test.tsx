import { act, render, screen } from "@testing-library/react";
import { ConsentProvider, useConsent } from "@/components/privacy/ConsentProvider";
import { ACCEPT_ALL, CONSENT_COOKIE } from "@/lib/privacy/consent";

function Choice(): React.ReactElement {
  const { record, resolved, save } = useConsent();
  return (
    <button type="button" onClick={() => void save(ACCEPT_ALL, "grant")}>
      {resolved && record ? JSON.stringify(record.choices) : "no choice yet"}
    </button>
  );
}

describe("ConsentProvider", () => {
  afterEach(() => {
    document.cookie = `${CONSENT_COOKIE}=; Max-Age=0; Path=/`;
    jest.restoreAllMocks();
  });

  it.each([
    ["is answered 429", async () => ({ ok: false, status: 429 }) as Response],
    ["cannot be reached", async () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("keeps the visitor's choice when the address that saves it %s", async (_how, answer) => {
    global.fetch = jest.fn(answer);
    render(
      <ConsentProvider>
        <Choice />
      </ConsentProvider>,
    );
    await act(async () => screen.getByRole("button").click());
    expect(screen.getByRole("button")).toHaveTextContent(JSON.stringify(ACCEPT_ALL));
    expect(document.cookie).toContain(`${CONSENT_COOKIE}=`);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
