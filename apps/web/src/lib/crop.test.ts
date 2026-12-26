import { expect, it } from "vitest";
import { fit, START } from "./crop";

const wide = { width: 200, height: 100 };
it("keeps the frame full of picture, whichever way it is turned", () => {
  expect(fit({ ...START, x: 9, y: 9 }, wide)).toEqual({ zoom: 1, turn: 0, x: 0.5, y: 0 });
  expect(fit({ ...START, turn: 5, x: -9, y: -9 }, wide)).toEqual({ zoom: 1, turn: 1, x: 0, y: -0.5 });
  expect(fit({ ...START, zoom: 9, y: 9 }, wide)).toMatchObject({ zoom: 3, y: 1 });
  expect(fit({ ...START, zoom: 0.2 }, wide).zoom).toBe(1);
});
