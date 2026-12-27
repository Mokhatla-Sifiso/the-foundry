jest.mock("framer-motion");
jest.mock("react-hot-toast", () => ({
  __esModule: true,
  default: Object.assign(jest.fn(), { error: jest.fn(), success: jest.fn() }),
}));
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import toast from "react-hot-toast";
import RecruiterPage from "@/app/recruiter/page";
const originalFetch = global.fetch;
function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}
function mockSession(account: unknown): void {
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("/api/recruiter/session")) return jsonResponse({ account });
    return jsonResponse({});
  }) as unknown as typeof global.fetch;
}
describe("RecruiterPage auto-resume", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });
  it("starts at the Gate when /api/recruiter/session returns no account", async () => {
    mockSession(null);
    render(<RecruiterPage />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Download my CV/i),
    );
  });
  it("jumps to Approved when /api/recruiter/session returns an account", async () => {
    mockSession({
      name: "Jordan Pillay",
      email: "jordan@acme.co",
      company: "Acme",
      role: "Frontend",
      url: "acme.co",
      verifiedAt: 1,
      isAdmin: false,
      screen: { decision: "approve", reason: "Verified." },
    });
    render(<RecruiterPage />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("You're verified."),
    );
    expect(screen.getByText(/Thanks, Jordan\./)).toBeInTheDocument();
  });
  it("falls back to the Gate when the session endpoint errors", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ message: "boom" }, 500),
    ) as unknown as typeof global.fetch;
    render(<RecruiterPage />);
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Download my CV/i),
    );
  });
});
describe("RecruiterPage sign-in", () => {
  const SAID = "If this address has access, you should get a code within a minute.";
  const REFUSED = "That code doesn't match. Try again.";
  afterEach(() => {
    global.fetch = originalFetch;
  });
  it("says one sentence after sending and after Resend, and leads back or on", async () => {
    const user = userEvent.setup();
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.includes("/session")) return jsonResponse({ account: null });
      return url.includes("/verify") ? jsonResponse({ message: REFUSED }, 401) : jsonResponse({});
    }) as unknown as typeof global.fetch;
    const send = (): Promise<void> =>
      user.click(screen.getByRole("button", { name: /Send sign-in code/i }));
    render(<RecruiterPage />);
    await user.click(await screen.findByRole("button", { name: /I already have access/i }));
    await user.type(screen.getByLabelText(/Work email/i), "jordan@acme.co");
    await send();
    expect(await screen.findByText(/you should get a 6-digit code/)).toHaveTextContent(
      "If jordan@acme.co has access",
    );
    await user.click(screen.getByText("Resend"));
    await waitFor(() => expect(jest.mocked(toast).mock.calls).toEqual([[SAID], [SAID]]));
    expect(toast.success).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText("Digit 1 of 6"));
    await user.paste("123456");
    await user.click(screen.getByRole("button", { name: /Verify email/i }));
    await screen.findByText(REFUSED);
    await user.click(screen.getByText("Use a different email", { selector: "button" }));
    expect(await screen.findByLabelText(/Work email/i)).toHaveValue("jordan@acme.co");
    await send();
    await screen.findByText("Check your inbox");
    expect(screen.queryByText(REFUSED)).toBeNull();
    await user.click(screen.getByText("Request access", { selector: "button" }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Request access");
  });
  it("keeps the code screen of sign-up as it was, on sending and on Resend", async () => {
    const user = userEvent.setup();
    jest.clearAllMocks();
    mockSession(null);
    render(<RecruiterPage />);
    await user.click(await screen.findByRole("button", { name: /Request access/i }));
    await user.type(screen.getByLabelText(/Full name/i), "Jo P");
    await user.type(screen.getByLabelText(/Work email/i), "j@a.co");
    await user.type(screen.getByLabelText(/^Company$/i), "Acme");
    await user.type(screen.getByLabelText(/Hiring for/i), "Lead");
    await user.type(screen.getByLabelText(/LinkedIn/i), "ac.me");
    await user.click(screen.getByLabelText(/Recruiter Terms/i));
    await user.click(screen.getByLabelText(/Privacy Policy/i));
    await user.click(screen.getByRole("button", { name: /Send verification code/i }));
    expect(await screen.findByText(/Enter the 6-digit code sent to/)).toHaveTextContent("j@a.co");
    expect(screen.queryByText("Use a different email")).toBeNull();
    await user.click(screen.getByText("Resend"));
    const told = [["Code sent to j@a.co"], ["New code sent."]];
    await waitFor(() => expect(jest.mocked(toast.success).mock.calls).toEqual(told));
    expect(toast).not.toHaveBeenCalled();
  });
});
