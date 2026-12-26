import { render, screen } from "@testing-library/react";
import PrivacyPage from "@/app/legal/privacy/page";

describe("Privacy Policy: launch updates (FR-UG-10)", () => {
  it("has the section the sign-up's consent box links to", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { name: "Launch updates" })).toHaveAttribute(
      "id",
      "launch-updates",
    );
  });

  it("states what is stored, the basis, how long it is kept and how to withdraw", () => {
    const { container } = render(<PrivacyPage />);
    const section =
      container.querySelector("#launch-updates")?.nextElementSibling?.nextElementSibling;
    const text = section?.textContent ?? "";
    expect(text).toContain("your email address, when you gave consent");
    expect(text).toContain("No IP address or browser details are stored with your sign-up");
    expect(text).toContain("your consent");
    expect(text).toContain("A sign-up you never confirm is deleted after 7 days");
    expect(text).toContain("use the unsubscribe link");
  });
});

describe("Privacy Policy: the attempt counters", () => {
  it("says what the counters go by and what they limit, and gives the day it was updated", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    expect(text).toContain(
      "Upstash (Redis), keeps short-lived attempt counters, by IP address or email address, that limit how often things such as sending a form, asking for a code or downloading a file can be repeated, to stop abuse.",
    );
    expect(text).toContain(
      "To stop abuse, the form counts attempts per IP address and per email address in short-lived counters.",
    );
    expect(text).not.toContain("expire within");
    expect(text).toContain("26 December 2026");
  });
});
