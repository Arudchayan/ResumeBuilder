import { blankResume } from "./schema/sections.js";
import type { ResumeDocument } from "./schema/resume.js";

/** Fictional example using reserved contact details. */
export function sampleResume(): ResumeDocument {
  return blankResume({
    name: "Maya Chen",
    headline: "Product designer · Transit & public services",
    summary:
      "I design wayfinding tools for people who use public transit. My work spans trip planning, station signage and accessible ticketing across three regional rail networks.",
    contact: {
      location: "Portland, OR",
      phone: "+1 503 555 0142",
      email: "maya@example.com",
    },
    links: [{ label: "Portfolio", url: "https://example.com/maya" }],
    skills: ["User research", "Prototyping", "Accessibility testing", "Figma", "HTML & CSS"],
    jobs: [
      {
        role: "Senior Product Designer",
        company: "Juniper Transit",
        location: "Portland, OR",
        start: "Apr 2022",
        end: "Present",
        sections: [{
          title: "Mobile ticketing",
          bullets: [
            "Redesigned checkout with a team of four engineers. Ticket purchases on mobile grew from 62% to 78% of all sales in six months.",
            "Tested ticket scanning with 24 riders who use screen readers and added audio cues for successful scans.",
          ],
        }],
      },
      {
        role: "Interaction Designer",
        company: "Northline Studio",
        location: "Seattle, WA",
        start: "Jun 2019",
        end: "Mar 2022",
        sections: [{
          title: "Station wayfinding",
          bullets: [
            "Mapped missed connections at six stations and piloted new transfer signs that cut wrong turns by 31% in field tests.",
            "Built a shared library of 48 route symbols for print, mobile and platform displays.",
          ],
        }],
      },
    ],
    projects: [{
      title: "Step-free PDX",
      description: "Created a map of accessible station entrances with 12 community volunteers. The team checks elevator routes every month.",
      tech: "OpenStreetMap, MapLibre",
      start: "2023",
      end: "Present",
      url: "",
    }],
    edus: [{ degree: "BFA, Graphic Design", school: "Portland State University", when: "2019" }],
  });
}
