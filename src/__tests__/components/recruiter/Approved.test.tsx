jest.mock("framer-motion");
jest.mock("react-hot-toast", () => ({ __esModule: true, default: { success: jest.fn() } }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn(async () => ({ ok: true })) }));
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import toast from "react-hot-toast";
import { Approved } from "@/components/recruiter/Approved";
import type { RecruiterAccount } from "@/lib/recruiter";
const ACCOUNT: RecruiterAccount = {
  name: "Jordan Pillay",
  email: "jordan@acme.co",
  company: "Acme Talent",
  role: "Senior Frontend Engineer",
  url: "acme.co",
  verifiedAt: 1717000000000,
};
describe("Approved", () => {
  it("renders the personalised headline, who card, and download link", () => {
    render(<Approved account={ACCOUNT} onSignOut={() => {}} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("You're verified.");
    expect(screen.getByText(/Thanks, Jordan\./)).toBeInTheDocument();
    expect(screen.getByText(ACCOUNT.name)).toBeInTheDocument();
    expect(screen.getByText(/Senior Frontend Engineer · Acme Talent/)).toBeInTheDocument();
    expect(screen.getByText(ACCOUNT.email)).toBeInTheDocument();
    const dl = screen.getByRole("link", { name: /Download CV \(PDF\)/i });
    expect(dl).toHaveAttribute("href", "/api/cv");
    expect(dl).toHaveAttribute("download", "Mzwakhe_Sifiso_Mokhatla_CV.pdf");
  });
  it("calls onSignOut when 'Not you? Sign out' is clicked", async () => {
    const onSignOut = jest.fn();
    const user = userEvent.setup();
    render(<Approved account={ACCOUNT} onSignOut={onSignOut} />);
    await user.click(screen.getByRole("button", { name: /Not you\? Sign out/i }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
  it("says above the two buttons that they do not yet cover everything", () => {
    const { container } = render(<Approved account={ACCOUNT} onSignOut={() => {}} />);
    expect(container.querySelector("details")?.textContent).toMatch(
      /or to delete it entirely\.\s*The buttons below do not yet cover everything, such as access requests: for the rest, email the address in the Privacy Policy\.\s*Export my data/,
    );
  });
  it("asks before it deletes an account, and says afterwards that the account was deleted", async () => {
    const asked = jest.spyOn(window, "confirm").mockReturnValue(true);
    const onDeleted = jest.fn();
    render(<Approved account={ACCOUNT} onSignOut={() => {}} onDeleted={onDeleted} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Delete my account" }));
    expect(asked.mock.calls).toEqual([
      [
        "Delete your account? This can't be undone. Access requests you sent are not deleted with it: to have them deleted, email the address in the Privacy Policy. You'll need to request access again to download the CV.",
      ],
    ]);
    expect(jest.mocked(toast.success).mock.calls).toEqual([["Your account was deleted."]]);
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
});
