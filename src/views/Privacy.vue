<template>
  <static-page title="Privacy" :sections="sections">
    <template #intro>
      This is the OpenAlex privacy policy. It explains what information we collect, how we
      use it, and the choices you have.
    </template>

    <static-section v-if="isChangeAhead" id="changes" title="What changes on January 26, 2027">
      <p class="section-body">
        We posted this notice on December 25, 2026, and made it clearer who can see the report on December 29. The
        change takes effect on January 26, 2027:
        <a href="/OpenAlex_privacy_policy_2027-01-26.pdf" target="_blank">read the new policy (PDF)</a>.
        Until then, the current policy below applies.
      </p>
      <p class="section-body">
        <b>Organizations with an annual plan will get a monthly usage report.</b> A library, for example, can
        then show what its plan is used for. Our current policy lets a library ask us for a summary like this.
        Under the new one, every organization with an annual plan gets it, and it covers more.
      </p>
      <ul class="section-list">
        <li>
          <b>Who is counted.</b> People whose OpenAlex account belongs to an organization with an annual plan, when
          they use the website signed in or use their personal API key. If your verified email address is on an
          organization's domain, your account belongs to it automatically, even if you never joined it yourself.
          <template v-if="organizationName">You're signed in, and your account belongs to <b>{{ organizationName }}</b>.</template>
          If you have no account, or yours belongs to no organization, nothing changes for you.
        </li>
        <li>
          <b>What the report shows about people.</b> Each month: how many members searched openalex.org, how many
          opened a work's page and how many used a personal API key, and how many searches, pages and API requests
          that came to.
        </li>
        <li>
          <b>Who sees the report.</b> Only the organization's administrators, and people they choose. An administrator is
          someone we have approved to run the organization's account, or someone an approved administrator has given that
          right. Working at the organization, or having an email address on its domain, is not enough.
        </li>
        <li>
          <b>The five-person rule.</b> Each of those three figures appears only when at least five different members
          contributed to it. When fewer did, we combine their use with later months and show it once at least five
          have. The report lists no members, and shows nobody's searches or the works they opened.
        </li>
        <li>
          <b>Two totals always appear, however few people are behind them.</b> One is the number of affiliation
          corrections members made. The other is the API use the organization's plan pays for: requests on its own
          keys and on high-volume keys its administrators gave to members. If only one person used those keys, that total
          is that person's API use, and an administrator who knows who has them can tell.
        </li>
        <li>
          <b>What we'll newly record.</b> When a counted member searches or opens a work's page, we'll make a note of
          it, without what they searched for. We remove the work's ID from the note after about an hour, and delete the
          note after 40 days. If fewer than five people are behind a figure, we keep a list of their accounts for up to
          90 days, so nobody is counted twice. Our ordinary request logs are separate and stay as they are: they record
          the full address of each request for three months.
        </li>
        <li>
          <b>How far back it goes.</b> To October 2026. We work out the months before February 2027 from the request
          logs we already keep. Because those reach back only three months, we began calculating and storing the
          totals on December 23, 2026. No organization sees them before January 26, 2027. After that, they stay in
          the report until the organization's account is deleted.
        </li>
        <li>
          <b>If you'd rather not be counted.</b> Write to
          <a href="mailto:privacy@openalex.org">privacy@openalex.org</a> at any time. We'll stop making notes about your
          account and leave it out of the three figures about people, for every month that isn't closed yet. If you
          write before January 26, 2027, we'll also take your use out of November and December 2026. Other closed months
          don't change, and API use the organization's plan pays for still counts. Your account keeps working as before.
        </li>
      </ul>
    </static-section>

    <static-section v-if="isFebruaryChangeAhead" id="changes-february" title="What changes on February 1, 2027">
      <p class="section-body">
        We posted this notice on December 29, 2026. These changes take effect on February 1, 2027. They are in the
        <a href="/OpenAlex_privacy_policy_2027-01-26.pdf" target="_blank">same new policy (PDF)</a>, marked with that date.
      </p>
      <ul class="section-list">
        <li>
          <b>Organizations without a plan.</b> The administrators we have approved, and nobody else there, will see how
          many accounts belong to the organization and how much those accounts used OpenAlex in total. When fewer than five
          people are behind a figure, we say "fewer than five". To add this up, we'll make the notes described above for
          the members of every organization, with or without a plan.
        </li>
        <li>
          <b>Groups of organizations, such as a library consortium.</b> The people we have approved to run the group will
          see each organization's monthly figures and their sum. The five-person rule applies to each organization.
        </li>
        <li>
          <b>Teams.</b> An organization's administrators will see how much of its budget each team used, as one total.
          In a small team, that total can reflect one person's use.
        </li>
        <li>
          <b>If you ask your organization for more usage.</b> When it gives you some of its budget, its administrators will
          see how much of that budget you use. They won't see your use of your own free allowance.
        </li>
        <li>
          <b>Lists your organization sends us.</b> An organization with an annual plan can send us lists of its researchers
          and their works, so that we can correct OpenAlex. We refuse files that hold information we don't want, such as
          government ID numbers, bank details, dates of birth or health information. We delete each file once the
          corrections are made, and after 30 days at most. Any change you make to your own profile takes priority.
        </li>
        <li>
          <b>Searching without an account.</b> (Added December 31, 2026.) When you first search, or open a page such as an
          author's, without signing in, the website will keep a random number in your browser. We'll use it only to count
          your free use apart from other people's on your network. It isn't based on you or your device, it stops working
          after seven days, and we delete it if you sign in.
        </li>
        <li>
          <b>What stays the same.</b> None of these reports lists a person, or shows anyone's searches or the works they
          opened. You can still write to <a href="mailto:privacy@openalex.org">privacy@openalex.org</a> if you'd rather
          not be counted.
        </li>
      </ul>
    </static-section>

    <static-section id="policy" title="Privacy policy">
      <p class="section-body">
        The canonical version is the PDF below
        (<a href="/OpenAlex_privacy_policy.pdf" target="_blank">download</a>).
      </p>
      <object
        data="/OpenAlex_privacy_policy.pdf"
        type="application/pdf"
        class="pdf-embed"
      >
        <p class="section-body">
          Your browser can't display embedded PDFs —
          <a href="/OpenAlex_privacy_policy.pdf" target="_blank">open the Privacy Policy (PDF)</a> instead.
        </p>
      </object>
    </static-section>

    <static-section id="related" title="Related documents">
      <ul class="section-list">
        <li><router-link to="/terms">Terms of service</router-link></li>
        <li><router-link to="/accessibility">Accessibility statement</router-link></li>
      </ul>
    </static-section>
  </static-page>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import StaticPage from '@/components/StaticPage/StaticPage.vue';
import StaticSection from '@/components/StaticPage/StaticSection.vue';

defineOptions({ name: 'PrivacyPage' });

// The section goes away by itself on the day the new policy takes effect (oxjob #3827).
const isChangeAhead = Date.now() < Date.UTC(2027, 0, 26);
// The same for the parts that start on 1 February (oxjob #2573).
const isFebruaryChangeAhead = Date.now() < Date.UTC(2027, 1, 1);

const store = useStore();
const organizationName = computed(() => store.state.user?.organizationName);

const sections = [
  ...(isChangeAhead ? [{ id: 'changes', label: 'Changes on January 26' }] : []),
  ...(isFebruaryChangeAhead ? [{ id: 'changes-february', label: 'Changes on February 1' }] : []),
  { id: 'policy', label: 'Privacy policy' },
  { id: 'related', label: 'Related documents' },
];
</script>
