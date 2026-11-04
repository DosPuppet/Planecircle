/**
 * Against the AI, after the game: "Rematch" plays the same game again, "Change the deck" another deck against the same
 * opponents. A duel started from the home screen (rematch, then another deck from the picker, which offers no editor);
 * the rematch after the page is reopened (the setup saved with the game); a three-player game, where the eliminated
 * player's banner offers the rematch; a Commander game, whose picker shows the Commander decks. Screenshots in
 * test-results/rematch/.
 * Requires: `npm run dev` running.
 */
import { mkdirSync } from "node:fs";
import { deckById } from "@mtgx/cards";
import { chromium } from "playwright";

const OUT = "test-results/rematch";
mkdirSync(OUT, { recursive: true });

type Entries = [number, string][];
type Store = {
  view: { over: boolean; turn: { number: number }; opponents: string[]; players: Record<string, { lost?: boolean }> } | null;
  localSetup: {
    player: { main: Entries; commander?: Entries };
    ai: { main: Entries }[];
    format: string;
  } | null;
  startGame(...args: unknown[]): void;
  decide(d: unknown): void;
};
type W = { __mtgx: { getState(): Store } };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(String(e)));
const fail = async (msg: string): Promise<never> => {
  await page.screenshot({ path: `${OUT}/failed.png` });
  console.log(`FAILED: ${msg}`);
  await browser.close();
  process.exit(1);
};
const setup = () => page.evaluate(() => (window as unknown as W).__mtgx.getState().localSetup);
/** A new game is under way: started, not over, the player still in it. */
const gameStarted = async (what: string) => {
  await page
    .waitForFunction(
      () => {
        const v = (window as unknown as W).__mtgx.getState().view;
        return !!v && !v.over && !Object.values(v.players).some((p) => p.lost);
      },
      undefined,
      { timeout: 20_000 },
    )
    .catch(() => fail(`${what}: no new game`));
};
/** Keeps the opening hand (mulligans: table turn by table turn), then concedes. */
const concede = async () => {
  await page
    .waitForFunction(
      () => {
        const v = (window as unknown as W).__mtgx.getState().view;
        return !!v && !v.over && v.turn.number >= 1;
      },
      undefined,
      { timeout: 20_000 },
    )
    .catch(() => undefined);
  await page
    .getByRole("button", { name: "Garder" })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  await page.waitForFunction(() => ((window as unknown as W).__mtgx.getState().view?.turn.number ?? 0) >= 1, undefined, {
    timeout: 20_000,
  });
  await page.evaluate(() => (window as unknown as W).__mtgx.getState().decide({ type: "concede" }));
};
const gameOver = async (what: string) => {
  await page
    .locator(".gameover")
    .waitFor({ timeout: 10_000 })
    .catch(() => fail(`${what}: no end-of-game window`));
};

// 1. Duel from the home screen: the end-of-game window offers the rematch and another deck.
await page.goto("http://localhost:5173/?fast");
await page.getByRole("button", { name: "Jouer contre l'IA" }).click();
await gameStarted("first duel");
const first = await setup();
if (first?.ai.length !== 1) await fail("no setup noted for the duel");
await concede();
await gameOver("duel");
for (const name of ["Revanche", "Changer de deck", "Retour au menu"])
  if (!(await page.locator(".gameover").getByRole("button", { name, exact: true }).count()))
    await fail(`"${name}" missing from the end-of-game window`);
await page.screenshot({ path: `${OUT}/1-duel-over.png` });

// Rematch: the same decks.
await page.locator(".gameover").getByRole("button", { name: "Revanche" }).click();
await gameStarted("rematch");
if (JSON.stringify(await setup()) !== JSON.stringify(first)) await fail("the rematch changed the decks");

// The page reopened: the game resumes, and its rematch still is offered.
await page.waitForTimeout(800); // the save is written after a short delay
await page.reload();
await gameStarted("resumed game");
await concede();
await gameOver("resumed game");
if (!(await page.locator(".gameover").getByRole("button", { name: "Revanche" }).count()))
  await fail("no rematch after the page was reopened");

// Another deck: the picker, with no editor, starts the game against the same opponent.
await page.locator(".gameover").getByRole("button", { name: "Changer de deck" }).click();
const picker = page.getByTestId("deck-picker");
await picker.waitFor({ timeout: 5_000 }).catch(() => fail("no deck picker"));
if (await picker.locator(".deck-edit").count()) await fail("the picker offers the deck editor");
await page.screenshot({ path: `${OUT}/2-picker.png` });
const other = picker.locator(".deck-tile:not(.on):not(.invalid) .deck-tile-main").first();
const otherName = (await other.locator(".deck-name").innerText()).trim();
await other.click();
await gameStarted("other deck");
const changed = await setup();
if (JSON.stringify(changed?.player.main) === JSON.stringify(first?.player.main)) await fail("the deck did not change");
if (JSON.stringify(changed?.ai) !== JSON.stringify(first?.ai)) await fail("the opponent changed with the deck");
console.log(`another deck: ${otherName}`);

// 2. Three players: eliminated, the banner offers the rematch without waiting for the end of the game.
const red = deckById("welcome-red").main;
const green = deckById("welcome-green").main;
const blue = deckById("welcome-blue").main;
await page.evaluate(([me, a, b]) => (window as unknown as W).__mtgx.getState().startGame(me, [a, b], undefined, "medium"), [
  green,
  red,
  blue,
] as const);
await gameStarted("three players");
await concede();
const banner = page.getByTestId("eliminated");
if (await banner.isVisible({ timeout: 5_000 }).catch(() => false)) {
  await page.screenshot({ path: `${OUT}/3-eliminated.png` });
  await banner.getByRole("button", { name: "Revanche" }).click();
} else {
  // The AIs may have finished the game already (fast mode).
  await gameOver("three players");
  await page.locator(".gameover").getByRole("button", { name: "Revanche" }).click();
}
await gameStarted("three-player rematch");
const three = await page.evaluate(() => (window as unknown as W).__mtgx.getState().view?.opponents.length);
if (three !== 2) await fail(`three-player rematch with ${three} opponents`);

// 3. Commander: the picker shows the Commander decks, the new deck comes with its commander.
const edgar = deckById("cmd-edgar-markov");
const yshtola = deckById("cmd-yshtola");
await page.evaluate(
  ([me, meCmd, ai, aiCmd]) =>
    (window as unknown as W).__mtgx
      .getState()
      .startGame(me, [ai], undefined, "medium", undefined, { player: meCmd, ai: [aiCmd] }, undefined, "commander"),
  [edgar.main, edgar.commander ?? [], yshtola.main, yshtola.commander ?? []] as const,
);
await gameStarted("Commander");
await concede();
await gameOver("Commander");
await page.locator(".gameover").getByRole("button", { name: "Changer de deck" }).click();
await picker.waitFor({ timeout: 5_000 }).catch(() => fail("no deck picker (Commander)"));
const tab = (await picker.locator('[role="tab"][aria-selected="true"]').innerText()).trim();
if (!tab.startsWith("Commander")) await fail(`the picker opens on "${tab}" rather than Commander`);
await page.screenshot({ path: `${OUT}/4-commander-picker.png` });
await picker.locator(".deck-tile:not(.on):not(.invalid) .deck-tile-main").first().click();
await gameStarted("other Commander deck");
const cmd = await setup();
if (cmd?.format !== "commander" || !cmd.player.commander?.length) await fail("the new deck came without its commander");
if (JSON.stringify(cmd?.player.commander) === JSON.stringify(edgar.commander)) await fail("the commander did not change");

console.log(
  errors.length
    ? `page errors: ${errors.join(" | ")}`
    : "ok: rematch and another deck against the AI (duel, resume, three players, Commander)",
);
await browser.close();
process.exit(errors.length ? 1 : 0);
