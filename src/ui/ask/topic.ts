import { position, type Position } from '../../core/study.ts';
import type { Card } from '../../core/cards.ts';
import { boardOf, handAt, isYou, YOU, type Round } from '../history.ts';

export interface Topic {
  cards?: Position | undefined;
  // A public lesson or dictionary entry, never a player's name or game log.
  lesson?: string | undefined;
  // The two price controls are local until the learner asks about them.
  chips?: { pot: number; call: number };
  focus?: Card;
  example?: boolean;
  target?: string;
}

// Use only the public snapshot, so an answer can never attach to a different hand.
export const identity = (topic: Topic) => JSON.stringify([topic.cards?.hole, topic.cards?.board, topic.lesson, topic.example, topic.chips]);
export const handSlot = () => 'hand/' + location.hash;

/** Project the table exactly as drawn. In particular, .board alone can include
 * cards after a fold or an all-in that the learner hasn't seen. */
export function fromTable(r: Round, dealt?: number): Topic {
  if (!isYou(r, YOU)) return {};
  const hand = handAt(r);
  const cards = position(hand.hole(YOU), boardOf(r).slice(0, dealt));
  if (!cards || hand.over || hand.toAct !== YOU) return { cards };
  const cap = hand.paid[YOU]! + hand.toCall;
  const pot = hand.paid.reduce((sum, paid) => sum + Math.min(cap, paid), 0);
  return { cards, chips: { pot, call: hand.toCall } };
}
