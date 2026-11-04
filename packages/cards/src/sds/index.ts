/**
 * Stardates (SDS): cards released with Star Trek. Not Standard-legal (except the reprints of Standard cards), playable
 * in "Unlimited" (PLAN-G).
 */
import type { CardScript } from "@mtgx/engine";
import { CARDS } from "./cards";

export const SDS_SCRIPTS: Record<string, CardScript> = { ...CARDS };
