import type { Metadata } from "next";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { DATA_CONTROLLER, PRIVACY_POLICY_VERSION } from "@/lib/privacy/policy";
const SINCE = "27 December 2026";
const ASKED = "27 December 2026";
const ENTERED = "27 December 2026";
const UPDATED = "28 December 2026";
export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Mzwakhe Mokhatla handles personal data on this site.",
  alternates: { canonical: "/legal/privacy" },
};
export default function PrivacyPage(): React.ReactElement {
  return (
    <LegalLayout title="Privacy Policy" version={PRIVACY_POLICY_VERSION} updatedAt={UPDATED}>
      <h2>Who I am</h2>
      <p>
        This site is operated personally by <strong>{DATA_CONTROLLER.name}</strong>, based in{" "}
        {DATA_CONTROLLER.location}. For any privacy question or to exercise the rights described
        below, email <a href={`mailto:${DATA_CONTROLLER.email}`}>{DATA_CONTROLLER.email}</a>.
      </p>

      <h2>What I collect, and why</h2>
      <p>
        Most of what I collect powers the recruiter verification flow on <code>/recruiter</code>.
        With your consent, I also collect usage analytics on this site, plus cookieless, anonymous
        page-load performance metrics that need no consent.
      </p>
      <ul>
        <li>
          <strong>Account details</strong>: when you enter the emailed code at guest, executive or
          recruiter entry, the site makes an account with your email address, if you have none yet,
          also if you go no further. It holds your name and email; recruiter sign-up adds your
          company, the role you&apos;re hiring for and a company website / LinkedIn URL.
        </li>
        <li>
          <strong>Access requests</strong>: when you ask for access through guest or executive
          entry, I keep your name, your email, what you asked for, your message, when you sent it,
          and what I decided and when. I use these to answer you. From {ASKED}, no network address
          or browser details are saved with a request. Requests sent on or before {ASKED} may still
          hold them; these have not yet been removed. A request stays until you ask me to delete it,
          or until you delete your account with &ldquo;Delete my account&rdquo;, if the request was
          sent with that account&apos;s email. Each request is also emailed to me, and that copy
          stays until I delete it; ask me and I will delete both.
        </li>
        <li>
          <strong>Contact messages</strong>: when you use the contact form, your name, your email,
          what it is about and your message are emailed to me. The site does not save them in its
          database. I keep the email until I delete it; ask me and I will. Sending one counts
          attempts by network address for a short time, to stop abuse.
        </li>
        <li>
          <strong>Authentication data</strong>, a one-time code emailed to your inbox, plus a
          session token after verification so you stay signed in.
        </li>
        <li>
          <strong>Sign-ins</strong>: each time you enter a code, at any entry, I keep when that
          sign-in started and when it runs out, so that you stay signed in. From {ENTERED}, no
          network address or browser details are kept with a new sign-in. Sign-ins made on or before{" "}
          {ENTERED} may still hold them; these have not yet been removed. Guest and executive entry
          make an account too: to delete it with its sign-ins, open <code>/recruiter</code>, sign in
          with the same email and use &ldquo;Delete my account&rdquo;.
        </li>
        <li>
          <p>
            <strong>Consent records</strong>: when you answer the cookie banner, or accept the Terms
            and this policy, I keep what you chose or accepted, what kind of answer it was, the
            policy version, the time, your account if you were signed in and, for an acceptance made
            through guest or executive entry, which of those two you used. From {SINCE}, a new
            record holds no network address and no browser details. I keep these as a record of
            consent (GDPR Article 7). A record made while you are signed out does not say who made
            it. Saving a banner answer also counts attempts by network address for a short time, to
            stop abuse; that count is not part of the record.
          </p>
          <p>
            Records saved on or before {SINCE} may still hold your network address, your browser
            details and, if you were signed out, a code made from the two. These have not yet been
            removed.
          </p>
        </li>
        <li>
          <strong>Usage analytics</strong>, only if you accept analytics cookies: pages viewed, the
          address of the page you came from, on this site or another, without anything after a
          &ldquo;?&rdquo;, approximate location, device and browser, and a random client ID,
          collected through Google Analytics so I can see how the site is used. Advertising and
          cross-site signals are switched off.
        </li>
        <li>
          <strong>Performance metrics</strong>: anonymous page-load timings (Core Web Vitals) and
          the page&apos;s route, collected through Vercel Speed Insights so I can see how fast the
          site is. This is cookieless, sets nothing on your device, is not tied to your identity,
          and runs under legitimate interest rather than consent.
        </li>
      </ul>
      <p>
        I do <strong>not</strong> sell data, run advertising, or share data with social networks.
        There is no marketing pixel on this site.
      </p>

      <h2>Lawful basis</h2>
      <ul>
        <li>
          <strong>Contract / pre-contract</strong> (GDPR Art. 6(1)(b)), you give your details, at
          sign-up or in an access request, to take a step toward a hiring conversation or to get the
          access you ask for.
        </li>
        <li>
          <strong>Legitimate interest</strong> (Art. 6(1)(f)), stopping abuse of the site, answering
          the messages you send me, and anonymous cookieless performance monitoring (Vercel Speed
          Insights).
        </li>
        <li>
          <strong>Consent</strong> (Art. 6(1)(a)), non-essential cookies, Google Analytics, and the
          launch update email.
        </li>
      </ul>

      <h2>Who processes the data with me</h2>
      <ul>
        <li>
          <strong>Neon</strong> (Postgres database), stores user records, access requests and
          consent logs.
        </li>
        <li>
          <strong>Resend</strong>, delivers the one-time verification code, the emails about access
          requests, your contact form message, and the launch update confirmation and announcement.
        </li>
        <li>
          <strong>Upstash</strong> (Redis), keeps short-lived attempt counters, by IP address or
          email address, that limit how often things such as sending a form, asking for a code or
          downloading a file can be repeated, to stop abuse.
        </li>
        <li>
          <strong>Vercel</strong> (Vercel Inc.), hosts the site and routes traffic, and processes
          anonymous, cookieless performance metrics through Speed Insights under legitimate
          interest. This data is transferred to the United States.
        </li>
        <li>
          <strong>Google</strong> (Google Analytics, Google Ireland Ltd / Google LLC), processes
          usage analytics, with a random ID for your browser, when you consent. This data is
          transferred to the United States.
        </li>
      </ul>
      <p>
        Each of these is a data processor under a Data Processing Agreement and only handles data on
        documented instructions.
      </p>

      <h2 id="launch-updates">Launch updates</h2>
      <p>
        If you ask to be told when the new version of this site is live, I send you one email when
        it launches, and nothing else.
      </p>
      <ul>
        <li>
          <strong>What I store</strong>: your email address, when you gave consent, and which
          version of this policy you agreed to, plus one-time codes for the confirm and unsubscribe
          links, kept only in scrambled (hashed) form. No IP address or browser details are stored
          with your sign-up. To stop abuse, the form counts attempts per IP address and per email
          address in short-lived counters.
        </li>
        <li>
          <strong>Lawful basis</strong>: your consent, given with the tick box and confirmed with
          the link I email you.
        </li>
        <li>
          <strong>How long</strong>: until the launch email is sent, then your address is deleted. A
          sign-up you never confirm is deleted after 7 days.
        </li>
        <li>
          <strong>Withdrawing</strong>: use the unsubscribe link in any of these emails, or email
          me. Your address is deleted straight away.
        </li>
      </ul>

      <h2>Retention</h2>
      <p>
        An account is kept until you delete it or ask me to delete it. Its sign-ins and the consent
        records linked to it go with it. When you delete it with &ldquo;Delete my account&rdquo;, so
        do the access requests sent with its email. Consent records that are not linked to an
        account are kept with no end date. None of these is deleted by age. A sign-in that has run
        out may be removed if its browser comes back with it.
      </p>

      <h2>Your rights</h2>
      <p>Under GDPR and similar laws (UK GDPR, POPIA, CCPA), you have the right to:</p>
      <ul>
        <li>
          <strong>Access</strong>, export your account data as JSON via <code>/recruiter</code> →
          &ldquo;Export my data&rdquo;. The file includes the access requests sent with your
          account&apos;s email. It does not hold everything: contact messages, a launch update
          sign-up, the emails I received about your requests and requests sent under another address
          are not in it. Email me and I will send you those. Cookie answers you gave while signed
          out are not in the file either, because they are not linked to an account. For each
          sign-in the file gives when it started and, where an older one still holds them, the
          network address and browser details. It does not give when it was renewed or runs out.
        </li>
        <li>
          <strong>Rectification</strong>, update your name, company, role, and URL by going through
          sign-up again with the same email.
        </li>
        <li>
          <strong>Erasure</strong>, delete your account via <code>/recruiter</code> → &ldquo;Delete
          my account&rdquo;. Your profile data and the access requests sent with your account&apos;s
          email are deleted with it. Contact messages, a launch update sign-up, the emails I
          received about your requests and requests sent under another address do not go with it:
          email me and I will delete them. For a request sent under another address, you can also
          sign in with that address and delete its account. Cookie answers you gave while signed out
          are not deleted with your account either, because they are not linked to it.
        </li>
        <li>
          <strong>Withdraw consent</strong>, reopen the cookie banner at any time with &ldquo;Cookie
          preferences&rdquo; at the bottom of any page. If you change your answer to no,
          Google&apos;s cookies are removed from this browser and counting stops in every open tab.
        </li>
        <li>
          <strong>Object / restrict</strong>, email me and I&apos;ll comply within 30 days (usually
          within 48 hours).
        </li>
        <li>
          <strong>Lodge a complaint</strong>, with your local supervisory authority (in South
          Africa, the Information Regulator; in the EU, your national DPA).
        </li>
      </ul>

      <h2>International transfers</h2>
      <p>
        My database is kept by Neon. The part of the site that saves data runs on Vercel in
        Washington, D.C., United States, and traffic may pass through Vercel&apos;s network in other
        places. Standard contractual clauses (or the equivalent transfer mechanism) are in place
        with each processor. If you consent to analytics, Google Analytics transfers usage data to
        the United States under Google&apos;s Standard Contractual Clauses and its EU&ndash;US Data
        Privacy Framework certification.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        When this policy changes materially, the version at the top of the page changes. A new
        version of this policy does not by itself bring back the cookie banner.
      </p>
    </LegalLayout>
  );
}
