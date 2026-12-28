"use client";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import { EASE } from "@/components/primitives/Reveal";
import { IconCheck, IconDown } from "@/components/primitives/icons";
import { Dots } from "./Dots";
import { SITE } from "@/lib/constants";
import { apiFetch } from "@/lib/api";
import type { RecruiterAccount } from "@/lib/recruiter";
type ApprovedProps = Readonly<{
  account: RecruiterAccount;
  onSignOut: () => void;
  onDeleted?: () => void;
}>;
export function Approved({ account, onSignOut, onDeleted }: ApprovedProps): React.ReactElement {
  const firstName = account.name.split(" ")[0];
  const fileName = SITE.cvFileName;
  const handleExport = (): void => {
    const link = document.createElement("a");
    link.href = "/api/recruiter/data";
    link.rel = "noopener";
    link.click();
  };
  const handleDelete = async (): Promise<void> => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        "Delete your account? This can't be undone. The access requests sent with this email are deleted with it, including any still waiting for an answer. Not deleted: my emails about them, requests sent under another address, contact messages and a launch update sign-up. To have those deleted, write to the address in the Privacy Policy. Cookie answers you gave while signed out are not linked to your account, so they stay. You'll need to request access again to download the CV.",
      )
    ) {
      return;
    }
    const res = await apiFetch<{
      ok: true;
    }>("/api/recruiter/account", {
      method: "DELETE",
    });
    if (!res.ok) return;
    toast.success("Your account was deleted.");
    if (onDeleted) onDeleted();
    else onSignOut();
  };
  return (
    <>
      <Dots step={3} />
      <motion.div
        className="seal"
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, ease: EASE, delay: 0.1 }}
        aria-hidden="true"
      >
        <IconCheck />
      </motion.div>
      <h1 className="t" style={{ textAlign: "center" }}>
        You&apos;re verified.
      </h1>
      <p className="sub" style={{ textAlign: "center", margin: "0 auto 22px" }}>
        Thanks, {firstName}. The full CV is unlocked for you on this device.
      </p>

      <div className="who">
        <span className="nm">{account.name}</span>
        <span className="meta">
          {account.role} · {account.company}
        </span>
        <span className="meta">{account.email}</span>
        <span className="badge">
          <IconCheck />
          Verified recruiter
        </span>
      </div>

      <a className="dl" href={SITE.cvHref} download={fileName}>
        Download CV (PDF)
        <IconDown />
      </a>

      <div style={{ textAlign: "center" }}>
        <button type="button" className="signout" onClick={onSignOut}>
          Not you? Sign out
        </button>
      </div>

      <details className="privacy-tools">
        <summary>Manage your data</summary>
        <p>
          Under GDPR and similar laws you can ask me for a copy of everything I hold about you or to
          delete it entirely.
        </p>
        <p>
          The buttons below cover your account and the access requests sent with this email. They do
          not cover everything, such as contact messages or a launch update sign-up: for the rest,
          email the address in the Privacy Policy.
        </p>
        <div className="privacy-tools-actions">
          <button type="button" className="signout" onClick={handleExport}>
            Export my data (JSON)
          </button>
          <button
            type="button"
            className="signout privacy-tools-delete"
            onClick={() => void handleDelete()}
          >
            Delete my account
          </button>
        </div>
      </details>
    </>
  );
}
