import { describe, expect, it } from "vitest";

import { cityNames, locations, sceneCity } from "./travel-cities";

describe("offline travel destinations", () => {
  it("prefers explicit places and keeps an explicitly unmarked scene unmarked", () => {
    const scene = { title: "东京的夜", subtitle: "从上海出发" };
    expect(sceneCity({ ...scene, city: "杭州" })).toBe("杭州");
    expect(sceneCity({ ...scene, city: "" })).toBe("");
    expect(sceneCity({ ...scene, city: "未收录" })).toBe("");
  });

  it("takes the first place in the title, then checks the description", () => {
    expect(sceneCity({ title: "从杭州去上海", subtitle: "东京" })).toBe("杭州");
    expect(sceneCity({ title: "散步", subtitle: "A day in New York" })).toBe(
      "纽约",
    );
    expect(sceneCity({ title: "小镇", subtitle: "坡上开满花" })).toBe("");
    expect(sceneCity({ title: "Chrome", subtitle: "Comparison" })).toBe("");
  });

  it("has one valid map point for each option", () => {
    expect(cityNames.length).toBe(locations.size);
    for (const city of cityNames) {
      const [lon, lat] = locations.get(city)!;
      expect(Math.abs(lon)).toBeLessThanOrEqual(180);
      expect(Math.abs(lat)).toBeLessThanOrEqual(90);
      expect(sceneCity({ title: city, subtitle: "" })).toBe(city);
    }
  });
});
