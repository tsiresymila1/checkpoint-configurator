import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addressVariants,
  formatDistance,
  formatDuration,
  googleDirections,
  haversineKm,
  inOrder,
  isPlaceholderAddress,
  routeCsv,
  within,
} from "../src/pages/geoview-geo.ts";

const montreal = { lat: 45.5017, lng: -73.5673 },
  toronto = { lat: 43.6532, lng: -79.3832 },
  laval = { lat: 45.6066, lng: -73.7124 };

test("the distance between two cities is the straight-line one, and zero for the same point", () => {
  const km = haversineKm(montreal, toronto);
  assert.ok(km > 500 && km < 510, String(km));
  assert.equal(haversineKm(montreal, montreal), 0);
  assert.ok(Math.abs(haversineKm(montreal, toronto) - haversineKm(toronto, montreal)) < 1e-9);
});

test("items within a radius come nearest first with their distance", () => {
  const items = [
    { id: "t", ...toronto },
    { id: "l", ...laval },
    { id: "m", ...montreal },
  ];
  const near = within(items, montreal, 50);
  assert.deepEqual(near.map((i) => i.id), ["m", "l"]);
  assert.ok(near[1].km > 10 && near[1].km < 20);
  assert.deepEqual(within(items, montreal, 1000).map((i) => i.id), ["m", "l", "t"]);
  assert.deepEqual(within(items, montreal, 0.1).map((i) => i.id), ["m"]);
});

test("distances and durations read naturally", () => {
  assert.equal(formatDistance(850), "850 m");
  assert.equal(formatDistance(12345), "12.3 km");
  assert.equal(formatDistance(250000), "250 km");
  assert.equal(formatDuration(20), "1 min");
  assert.equal(formatDuration(2710), "45 min");
  assert.equal(formatDuration(3600), "1 h");
  assert.equal(formatDuration(3900), "1 h 05");
});

test("the travel order puts the points where the route service said", () => {
  assert.deepEqual(inOrder(["a", "b", "c"], [0, 2, 1]), ["a", "c", "b"]);
  assert.deepEqual(inOrder(["a"], [0, 5]), ["a"]);
});

test("a Google Maps link has an origin, a destination and the stops between, at most 11 points", () => {
  const link = googleDirections([montreal, laval, toronto], false);
  const url = new URL(link.url);
  assert.equal(url.searchParams.get("origin"), "45.501700,-73.567300");
  assert.equal(url.searchParams.get("destination"), "43.653200,-79.383200");
  assert.equal(url.searchParams.get("waypoints"), "45.606600,-73.712400");
  assert.equal(link.used, 3);
  const back = new URL(googleDirections([montreal, laval], true).url);
  assert.equal(back.searchParams.get("destination"), back.searchParams.get("origin"));
  const many = Array.from({ length: 20 }, (_, i) => ({ lat: 45 + i / 100, lng: -73 }));
  assert.equal(googleDirections(many, false).used, 11);
});

test("a CSV neutralises formulas and doubles quotes", () => {
  const csv = routeCsv([
    { name: '=HYPERLINK("x")', address: 'Say "hi", ok', km: "12.3 km", minutes: 14 },
    { name: "+cmd", address: "Rue A" },
  ]);
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(lines[1].includes('"Say ""hi"", ok"'));
  assert.ok(lines[2].includes(`"'+cmd"`));
});

test("an address that is not found is tried again without its street, then by area", () => {
  const full = "2600 Avenue Marie-Curie, Saint-laurent, Quebec, H4S 2C3, Canada";
  assert.deepEqual(addressVariants(full), [
    { text: full, approximate: false },
    { text: "Saint-laurent, Quebec, H4S 2C3, Canada", approximate: true },
    { text: "Quebec, H4S 2C3, Canada", approximate: true },
  ]);
  assert.deepEqual(addressVariants("Ontario, Canada"), [{ text: "Ontario, Canada", approximate: false }]);
  assert.equal(addressVariants("A, B, C").length, 2);
});

test("an address made of placeholders names no place", () => {
  assert.equal(isPlaceholderAddress("TBD, TBD, ON, TBD, Canada"), true);
  assert.equal(isPlaceholderAddress("tbd, tbd, Türkiye, tbd, Türkiye"), true);
  assert.equal(isPlaceholderAddress("N/A, n/a, Quebec"), true);
  // One unknown part (no postal code yet) is still an address.
  assert.equal(isPlaceholderAddress("2600 Avenue Marie-Curie, Saint-Laurent, Quebec, TBD, Canada"), false);
  assert.equal(isPlaceholderAddress("Ontario, Canada"), false);
  assert.equal(isPlaceholderAddress(""), false);
});
