<template>
  <static-page title="Team" :sections="sections">
    <template #intro>
      We're a small team with a big vision.
    </template>

    <static-section id="staff" title="Staff">
      <p class="section-body">Our paid full-time and contract staff handle day-to-day operations.</p>
      <div class="d-flex flex-wrap">
        <person-card
            v-for="person in displayPeople('staff')"
            :key="person.name"
            :person="person"
            :section="'staff'"
            class="person-card"
        />
      </div>
    </static-section>

    <static-section id="board" title="Board of Directors">
      <p class="section-body">Our volunteer board of directors governs our company.</p>
      <div class="d-flex flex-wrap">
        <person-card
            v-for="person in displayPeople('board')"
            :key="person.name"
            :person="person"
            class="person-card"
        />
      </div>
    </static-section>

    <static-section id="advisory-board" title="Advisory Board">
      <p class="section-body">
        Our volunteer advisory board represents our community.
        <a href="https://docs.google.com/document/d/1TVEsfqRLAcNpiZkvFuKoGKVo6FVNwisRsThnz78kgI4/edit?tab=t.0#heading=h.mbrwjopt6w77">Learn more here</a>.
      </p>
      <div class="d-flex flex-wrap">
        <person-card
            v-for="person in displayPeople('advisory board')"
            :key="person.name"
            :person="person"
            class="person-card"
        />
      </div>
    </static-section>
  </static-page>
</template>


<script>
// oxjob #1689 Nuxt trial: Vite has no require(); static image imports.
import teamImg0 from '@/assets/team/jason-priem.png';
import teamImg1 from '@/assets/team/casey-meyer.jpeg';
import teamImg2 from '@/assets/team/kyle_headshot_thumb.jpg';
import teamImg3 from '@/assets/team/steve-gruber.jpeg';
import teamImg4 from '@/assets/team/rohan-mantena.jpg';
import teamImg5 from '@/assets/team/heather-joseph.png';
import teamImg6 from '@/assets/team/ethan-white.png';
import teamImg7 from '@/assets/team/johanna-mcentyre.jpg';
import teamImg8 from '@/assets/team/Juan-Pablo-Alperin.jpg';
import teamImg9 from '@/assets/team/eric-jeangirard.png';
import teamImg10 from '@/assets/team/rick-tankersley.jpg';
import teamImg13 from '@/assets/team/Amelie-Church.jpg';
import teamImg15 from '@/assets/team/Nees-Jan-van-Eck.jpg';
import teamImg18 from '@/assets/team/Gael-Bernard.jpg';
import teamImg19 from '@/assets/team/nick-selby.jpg';
import teamImg20 from '@/assets/team/maica-poirier-murphy.jpg';
import teamImg21 from '@/assets/team/Adam-Buttrick.jpg';
import teamImg22 from '@/assets/team/Laetitia-Bracco.jpg';
import teamImg23 from '@/assets/team/Meredith-Schmehl.jpg';
import teamImg24 from '@/assets/team/Alysson-Fernandes-Mazoni.jpg';
import teamImg25 from '@/assets/team/Andrea-Collivignarelli.jpg';
import PersonCard from "@/components/PersonCard";
import StaticPage from "@/components/StaticPage/StaticPage.vue";
import StaticSection from "@/components/StaticPage/StaticSection.vue";


export default {
  name: "Team",
  components: {
    PersonCard,
    StaticPage,
    StaticSection,
  },
  data: () => ({
    dialogIsOpen: false,
    sections: [
      {id: "staff", label: "Staff"},
      {id: "board", label: "Board of Directors"},
      {id: "advisory-board", label: "Advisory Board"},
    ],
    people: [
      {
        name: "Jason Priem",
        img: teamImg0,
        title: "CEO",
        fte: "full-time",
        categories: ["staff", "board"],
        links: [
          {
            anchor: "Twitter",
            href: "https://twitter.com/jasonpriem",
          },
          {
            anchor: "Google Scholar",
            href: "https://scholar.google.ca/citations?user=w32jC0YAAAAJ&hl=en",
          },
          {
            anchor: "Speaker bio",
            href: "https://docs.google.com/document/d/1SkUuOYrpfUF-LC7aC1sBa_phG-_qN-f3hkL9fMooTm4",
          },
        ],
        bio: "Jason is a longtime advocate for Open Science and open metrics. As a PhD student, he helped create the field of <a href=\"https://en.wikipedia.org/wiki/Altmetrics\">altmetrics</a> by coining the term and authoring the <a href=\"https://altmetrics.org\">Altmetrics Manifesto.</a> He holds a BA in history and MEd in education, both from the University of Florida."
      },

      {
        name: "Casey Meyer",
        img: teamImg1,
        title: "CTO",
        fte: "full-time",
        categories: ["staff"],
        links: [
          {
            anchor: "Intro blog post",
            href: "https://blog.ourresearch.org/meet-casey-now-full-time-with-ourresearch",
          },
        ],
        bio: "Casey is a software engineer, father of three, and a former US Air Force officer. He has a background in cyber security and holds a BS in Political Science from the University of California, Davis, and an MA in Global Security Studies from American Military University."
      },

      {
        name: "Kyle Demes",
        img: teamImg2,
        title: "COO",
        fte: "full-time",
        categories: ["staff"],
        links: [
        ],
        bio: "Using data to make better decisions drives Kyle. A former marine ecologist, he has spent the last 9 years working with governments and universities on developing and implementing data-driven research strategies. His spare time is split between his communities and the shorelines and mountains near Vancouver.<br><br><strong>Admin inquiries:</strong> +1 (778) 877-9802"
      },


      {
        name: "Steve Gruber",
        img: teamImg3,
        title: "Sales",
        fte: "part-time",
        categories: ["staff"],
        bio: "Steve co-founded VA Partners and has over 25 years of professional sales, marketing, and business development experience in Canada and the USA. He has dramatically increased sales at growing companies in a range of industries from business software, IT, telecom, clean-tech, fintech and industrial sectors. Steve loves selling and the thrill of the close!"
      },

      {
        name: "Rohan Mantena",
        img: teamImg4,
        title: "Software & Data Engineer",
        fte: "full-time",
        categories: ["staff"],
        links: [
        ],
        bio: "Rohan is a software and data engineer working on OpenAlex's data pipeline. He holds a BA in Data Science from the University of California, Berkeley. In his free time he enjoys anything outdoors."
      },

      {
        name: "Nick Selby",
        img: teamImg19,
        title: "Software Engineer",
        fte: "full-time",
        categories: ["staff"],
        links: [
        ],
        bio: "Nick is a software engineer who is passionate about engineering that centers users and their communities. He has a background in renewable energy and holds a B.S. in Mechanical Engineering from the Georgia Institute of Technology, an M.S. in Mechanical Engineering from MIT, and a Ph.D. in Electrical Engineering and Computer Science from MIT."
      },

      {
        name: "Maïca Poirier Murphy",
        img: teamImg20,
        title: "Community Lead",
        fte: "full-time",
        categories: ["staff"],
        links: [
        ],
        bio: "Maïca Poirier Murphy is OpenAlex's Community Lead. She has spent 15 years of her career in Canadian higher education, advising colleges and universities on strategy and convening the conversations the sector has been eager to have. Along the way, she became an OpenAlex user herself, building bibliometric benchmarks for Canadian universities from its open data. Now she brings together the people who rely on the research record for their own work and believe it should be open to everyone.<br><br>Maïca holds degrees in English literature and cultural theory and is fully bilingual in French and English. She lives in Nova Scotia, Canada, where you'll usually find her either running or enjoying time by the ocean or in the woods.<br><br>If you work with research data, or care about who gets to see it, she'd love to hear from you."
      },

      {
        name: "Heather Joseph",
        img: teamImg5,
        title: "Board",
        categories: ["board"],
        fte: "volunteer",
        links: [
          {
            anchor: "Twitter",
            href: "https://twitter.com/hjoseph",
          },
        ],
        bio: "Heather Joseph is the Executive Director of the Scholarly Publishing and Academic Resources Coalition (SPARC) and the convener of the Alliance for Taxpayer Access. Prior to coming to SPARC, she spent 15 years as a publisher in both commercial and not-for-profit publishing organizations. She served as the publishing director at the American Society for Cell Biology, which became the first journal to commit its full content to the NIH’s pioneering open repository, PubMed Central. Heather has served on the Board of Directors of numerous not-for-profit organizations, including the Public Library of Science. She is a frequent speaker and writer on scholarly communications in general, and on open access in particular."
      },

      {
        name: "Ethan White",
        img: teamImg6,
        title: "Board",
        fte: "volunteer",
        categories: ["board"],
        links: [
          {
            anchor: "Twitter",
            href: "https://twitter.com/ethanwhite",
          },
        ],
        bio: "Ethan White studies data-intensive problems in ecology including ecological forecasting and using remote sensing to understand individual level patterns in ecological systems at large scales. He is actively involved in communities focused on computational training, open science, and EDI as a Data Carpentry co-founder, Ecological Forecasting Initiative founding member and steering committee member, and co-founder of the weecology interdisciplinary research group."
      },

      {
        name: "Johanna McEntyre",
        img: teamImg7,
        title: "Board",
        fte: "volunteer",
        categories: ["board"],
        links: [
        ],
        bio: "Jo has served as the Deputy Director of the European Bioinformatics Institute since 2024, after serving as an Associate Director of EMBL-EBI Services with responsibility for data resources, and the Team Leader for Literature Services. Prior to joining EMBL-EBI, Jo was a staff scientist at the NCBI, National Library of Medicine, NIH, USA. Jo’s primary focus has been on the integration of the open access literature with life sciences data, to support the development of new ways to access and discover research information. This has led to interests in the areas of text and data mining, curation, and scientific credit and impact systems. She holds a PhD in plant biology from Manchester Metropolitan University."
      },

      {
        name: "Juan Pablo Alperin (Chair)",
        img: teamImg8,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Juan Pablo Alperin is an Associate Professor in Publishing, the Scientific Director of the Public Knowledge Project, and the Co-Director of the Scholarly Communications Lab at Simon Fraser University."
      },

      {
        name: "Eric Jeangirard",
        img: teamImg9,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Eric is a data scientist at the French Ministry of Higher Education and Research. He has over 15 years' experience in developing data-driven tools, both in the private sector (airlines, banks, online marketplaces) and in the public sector."
      },

      {
        name: "Rick Tankersley",
        img: teamImg10,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Rick is Vice President for Research and Dean of the Graduate School at Portland State University, where he leads efforts to enhance research excellence, support graduate education, and measure the societal impact of PSU’s work. With nearly 30 years of experience, he focuses on leveraging research data analytics and intelligence to grow and strengthen PSU’s research enterprise and support evidence-based decision-making. A former NSF program director and researcher in marine ecology, Rick is passionate about using data-driven strategies to foster innovation and collaboration, aligning with OpenAlex’s mission to improve access to and understanding of global research trends."
      },

      {
        name: "Amélie Church",
        img: teamImg13,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Amélie Church is co-director of Sorbonne University Library in Paris, France. She is in charge of implementing the University’s Open Science policy regarding open access to publications, open data and open research information. She participated in the elaboration of the Barcelona Declaration on Open Research Information, and is an elected representative at the board of HAL, the French national repository."
      },

      {
        name: "Nees Jan van Eck",
        img: teamImg15,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Nees Jan van Eck is senior researcher at the Centre for Science and Technology Studies (CWTS) at Leiden University in the Netherlands, where he leads data infrastructure projects and coordinates the Information & Openness focal area. Drawing on extensive technical expertise and deep knowledge of diverse scientometric data sources and tools, Nees Jan focuses on studying and developing infrastructures, algorithms, and tools to support research assessment, science policy, and scholarly communication. As a committed advocate for transparent and democratic decision-making in science, he emphasizes the importance of open and equitable access to research information. Nees Jan is the architect and lead developer of the CWTS Leiden Ranking Open Edition, the first fully transparent worldwide university ranking based on open and reproducible data. He is also the developer of VOSviewer, a widely used software tool for analyzing and visualizing bibliometric data, which has been cited in more than 50,000 scientific publications."
      },

      {
        name: "Gaël Bernard",
        img: teamImg18,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Gaël Bernard is a data scientist in the Institutional Data and Analytics unit at EPFL in Lausanne, Switzerland. He enjoys designing and implementing algorithms, developing innovative web-based applications, and exploring new use cases for AI. He holds a PhD in Information Systems and co-founded Odaia, an AI-driven customer engagement platform tailored to the Life Sciences industry."
      },

      {
        name: "Adam Buttrick",
        img: teamImg21,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Adam Buttrick is a Data Engineer at DataCite, where he works on the quality, completeness and connectedness of metadata for DataCite and ROR. Before DataCite, he was product manager for the persistent identifier portfolio at the California Digital Library, where he helped grow ROR into the default identifier for research and funding organizations, and earlier, at Crossref, he built ROR’s first data infrastructure. He also helped launch the Collaborative Metadata Enrichment Taskforce (COMET), which channels community enrichment into persistent identifier records."
      },

      {
        name: "Laetitia Bracco",
        img: teamImg22,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Laetitia Bracco is Deputy Head of Research Support Services at the Université de Lorraine library in France. Since 2021 she has led the development of the French Open Science Monitor for data and software, and since 2024 she has coordinated the Open Science Monitoring Initiative (OSMI). At her university she trains people to use OpenAlex and leads the work on improving its data, as the university moves its bibliometric practice to OpenAlex in line with the Barcelona Declaration."
      },

      {
        name: "Andrea Collivignarelli",
        img: teamImg25,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Andrea Collivignarelli works in the Open Science Policy Support Office at the University of Milan and on the university’s diamond open access publishing. Andrea’s focus is diamond open access: research that is free to read and free to publish, run by independent academic editorial boards. That means complete and accurate metadata so that scholar-led journals are fully indexed, better dissemination, and community tools that let academics enrich and check the data themselves."
      },

      {
        name: "Alysson Fernandes Mazoni",
        img: teamImg24,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Alysson Fernandes Mazoni is a postdoctoral researcher at the University of Campinas (Unicamp) in Brazil and a visiting researcher at Leiden University. Alysson runs the data infrastructure for the <a href=\"https://multiobs.org\">multiobs.org</a> research group at Unicamp, where OpenAlex is one of the main links between its datasets, and has used OpenAlex since its first versions. Alysson wants to enrich OpenAlex with local and national data, improve its disambiguation, and build data infrastructure that lets more people use it whatever their computing resources."
      },

      {
        name: "Meredith Schmehl",
        img: teamImg23,
        title: "Advisory Board",
        fte: "volunteer",
        categories: ["advisory board"],
        links: [
        ],
        bio: "Meredith Schmehl is Open Science Strategy Program Coordinator at the Howard Hughes Medical Institute (HHMI). She led the redesign of HHMI’s publication tracking with OpenAlex data at its core, which produced a Compliance Dashboard where HHMI lab heads see their research outputs in one place and how they meet HHMI’s publication policies, and she was a key architect of HHMI’s Immediate Access to Research policy. She is interested in the metadata infrastructure, from ORCID iDs to grant IDs, that builds trust in scientific publishing, especially for preprints and other outputs that have not traditionally been treated as first-class scholarly objects."
      },

    ]
  }),
  methods: {
    displayPeople(category){
      const ret = this.people.filter(p => p.categories.includes(category))
      ret.sort(function(a, b){
        const  aLastName = a.name.split(" ")[1]
        const  bLastName = b.name.split(" ")[1]

        if (b.name.includes("Juan Pablo")) {
          return 1;
        }

        return (aLastName > bLastName) ? 1 : -1;
      })
      return ret
    }
  },
  metaInfo() {
    return {
      title: "Team"
    }
  },
}
</script>


<style lang="scss" scoped>
.v-image {
  border-radius: 5px !important;
}
.person-card {
  display: flex;
  flex-direction: column;
}
</style>
