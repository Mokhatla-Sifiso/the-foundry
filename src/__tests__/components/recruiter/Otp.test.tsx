import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Otp } from "@/components/recruiter/Otp";
const inputs = (): HTMLInputElement[] =>
  Array.from(document.querySelectorAll(".otp input")) as HTMLInputElement[];
const LINE =
  "If jordan@acme.co has access, you should get a 6-digit code within a minute. Enter it below.";
const NOTE =
  "Nothing yet? Check the spelling of the address and your spam folder, then press Resend. A code expires in 5 minutes.";
const WAS = [
  "Enter the 6-digit code sent to jordan@acme.co to confirm it's yours.",
  "The code lands in your inbox within a few seconds and expires in 5 minutes. Didn't get it? Resend",
];
describe("Otp", () => {
  it("at sign-in says what to expect and leads to another address or the request form", async () => {
    const signIn = { onDifferentEmail: jest.fn(), onRequestAccess: jest.fn() };
    const user = userEvent.setup();
    const { container } = render(
      <Otp email="jordan@acme.co" onVerify={() => {}} onResend={() => {}} {...{ signIn }} />,
    );
    for (const words of [LINE, NOTE]) expect(container).toHaveTextContent(words);
    for (const words of WAS) expect(container).not.toHaveTextContent(words);
    screen.getByText("Use a different email", { selector: "button" }).focus();
    await user.keyboard("{Enter}");
    expect(
      [signIn.onDifferentEmail, signIn.onRequestAccess].map((f) => f.mock.calls.length),
    ).toEqual([1, 0]);
    screen.getByText("Request access", { selector: "button" }).focus();
    await user.keyboard(" ");
    expect(signIn.onRequestAccess).toHaveBeenCalledTimes(1);
  });
  it("elsewhere is as it was", () => {
    const { container } = render(
      <Otp email="jordan@acme.co" onVerify={() => {}} onResend={() => {}} />,
    );
    for (const words of WAS) expect(container).toHaveTextContent(words);
    expect(screen.queryAllByRole("button").map((button) => button.textContent)).toEqual([
      "Verify email",
      "Resend",
    ]);
  });
  it("renders 6 inputs and the email in the note", () => {
    render(<Otp email="jordan@acme.co" onVerify={() => {}} onResend={() => {}} />);
    expect(inputs().length).toBe(6);
    expect(screen.getByText("jordan@acme.co")).toBeInTheDocument();
  });
  it("advances focus on each digit and disables verify until all 6 are filled", async () => {
    const onVerify = jest.fn();
    const user = userEvent.setup();
    render(<Otp email="jordan@acme.co" onVerify={onVerify} onResend={() => {}} />);
    const verify = screen.getByRole("button", { name: /Verify email/i });
    expect((verify as HTMLButtonElement).disabled).toBe(true);
    const all = inputs();
    for (let i = 0; i < 6; i += 1) {
      all[i].focus();
      await user.keyboard(String(i + 1));
    }
    expect((verify as HTMLButtonElement).disabled).toBe(false);
    await user.click(verify);
    expect(onVerify).toHaveBeenCalledWith("123456");
  });
  it("distributes pasted digits across boxes", async () => {
    const user = userEvent.setup();
    render(<Otp email="jordan@acme.co" onVerify={() => {}} onResend={() => {}} />);
    const first = inputs()[0];
    first.focus();
    await user.paste("987654");
    const after = inputs()
      .map((i) => i.value)
      .join("");
    expect(after).toBe("987654");
  });
  it("backspace on empty box moves focus to previous", async () => {
    const user = userEvent.setup();
    render(<Otp email="jordan@acme.co" onVerify={() => {}} onResend={() => {}} />);
    const all = inputs();
    all[0].focus();
    await user.keyboard("1");
    expect(document.activeElement).toBe(all[1]);
    await user.keyboard("{Backspace}");
    expect(document.activeElement).toBe(all[0]);
  });
  it("shows caller-supplied error text + aria-invalid on inputs", () => {
    render(
      <Otp
        email="jordan@acme.co"
        error="That code doesn't match. Try again."
        onVerify={() => {}}
        onResend={() => {}}
      />,
    );
    expect(screen.getByText(/That code doesn't match/i)).toBeInTheDocument();
    expect(inputs()[0].getAttribute("aria-invalid")).toBe("true");
  });
  it("Resend triggers onResend", async () => {
    const onResend = jest.fn();
    const user = userEvent.setup();
    render(<Otp email="jordan@acme.co" onVerify={() => {}} onResend={onResend} />);
    await user.click(screen.getByText("Resend"));
    expect(onResend).toHaveBeenCalledTimes(1);
  });
});
