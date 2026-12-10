/* global __ENV, __VU */
// k6 load test: simulates job seekers browsing Velpo.
// Run:  docker run --rm -i -e BASE_URL=http://host.docker.internal:3100 -e PROFILE=load grafana/k6 run - < load/k6-explore.js
import { check, group, sleep } from "k6";
import http from "k6/http";
import { Rate, Trend } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://localhost:3100";
const PROFILE = __ENV.PROFILE || "smoke";

const SLUGS = [
  "anthropic", "openai", "databricks", "figma", "discord", "airtable", "brex", "scale-ai", "gusto", "mercury",
  "chime", "faire", "flexport", "notion", "perplexity", "harvey", "sigma-computing", "rippling", "retool", "plaid",
];
const PREFIXES = ["an", "eng", "data", "soft", "prod", "des", "sal", "no", "ml", "rec", "fin", "sec"];
const QUERIES = ["engineer", "product", "design", "data", "sales", "manager", "research", "security", "intern", "recruit"];

const profiles = {
  smoke: { stages: [{ duration: "30s", target: 20 }] },
  // Target: 1,000 concurrent users.
  load: {
    stages: [
      { duration: "1m", target: 250 },
      { duration: "1m", target: 1000 },
      { duration: "3m", target: 1000 },
      { duration: "30s", target: 0 },
    ],
  },
};

export const options = {
  scenarios: { browse: { executor: "ramping-vus", startVUs: 0, stages: profiles[PROFILE].stages, gracefulRampDown: "20s" } },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
    "http_req_duration{kind:api}": ["p(95)<500"],
    "http_req_duration{kind:page}": ["p(95)<500"],
    checks: ["rate>0.99"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const rateLimited = new Rate("rate_limited");
const journey = new Trend("journey_duration", true);

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const think = (min, max) => sleep(min + Math.random() * (max - min));

// Each VU acts as a distinct client IP (real users are). Locally, the per-IP
// limiter trusts X-Forwarded-For; on the hosting platform the edge sets it.
function params(kind, name) {
  return {
    headers: { "X-Forwarded-For": `10.${(__VU >> 16) & 255}.${(__VU >> 8) & 255}.${__VU & 255}`, Accept: "application/json" },
    tags: { kind, name },
    timeout: "10s",
  };
}

function get(path, kind, name) {
  const res = http.get(`${BASE}${path}`, params(kind, name));
  rateLimited.add(res.status === 429);
  return res;
}

export default function explore() {
  const start = Date.now();

  group("open app", () => {
    const home = get("/", "page", "home");
    check(home, { "home 200": (r) => r.status === 200 && r.body.includes("Velpo") });
    const map = get("/api/map", "api", "map");
    check(map, { "map 200": (r) => r.status === 200 });
  });
  think(1, 3);

  const slug = pick(SLUGS);
  group("search and open a company", () => {
    const ac = get(`/api/autocomplete?q=${pick(PREFIXES)}`, "api", "autocomplete");
    check(ac, { "autocomplete 200": (r) => r.status === 200 });
    const c = get(`/api/companies/${slug}`, "api", "company");
    check(c, { "company 200": (r) => r.status === 200 });
    const jobs = get(`/api/jobs?company=${slug}&limit=20`, "api", "jobs_company");
    check(jobs, { "jobs 200": (r) => r.status === 200 });
  });
  think(2, 5);

  if (Math.random() < 0.4) {
    group("search roles", () => {
      const term = pick(QUERIES);
      const q = get(`/api/jobs?q=${term}&limit=20`, "api", "jobs_search");
      check(q, { "job search 200": (r) => r.status === 200 });
      const next = q.status === 200 ? q.json("nextCursor") : null;
      if (next && Math.random() < 0.5) {
        think(1, 3);
        const p2 = get(`/api/jobs?q=${term}&limit=20&cursor=${encodeURIComponent(next)}`, "api", "jobs_page2");
        check(p2, { "page 2 ok": (r) => r.status === 200 });
      }
    });
  }

  if (Math.random() < 0.2) {
    const page = get(`/companies/${slug}`, "page", "company_page");
    check(page, { "company page 200": (r) => r.status === 200 });
  }

  journey.add(Date.now() - start);
  think(2, 5);
}
