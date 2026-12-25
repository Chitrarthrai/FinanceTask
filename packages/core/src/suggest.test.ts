import { expect, it } from "vitest";
import { closestWord } from "./suggest";

const titles = ["Zomato", "Zomato dinner", "Uber to office", "Chai & samosa", "Rent"];
it("finds the word that was probably meant, and how many titles have it", () => {
  expect(closestWord("zomto", titles)).toEqual({ word: "Zomato", count: 2 });
  expect(closestWord("ubr", titles)).toEqual({ word: "Uber", count: 1 });
  expect(closestWord("samsoa", titles)).toEqual({ word: "samosa", count: 1 });
});
it("stays quiet when nothing is close, the text is too short, or it is a number", () => {
  for (const q of ["swiggy", "re", "450", ""]) expect(closestWord(q, titles)).toBeNull();
  expect(closestWord("rent", titles)).toBeNull(); // it matches already, so there is nothing to correct
});
