import type { Level } from '@ludo/ai';
import { partnerOf } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import type { PhotoPreference } from '@ludo/protocol';

/** Each colour also has a shape, so the game does not rely on colour alone. */
export const PLAYER_STYLE: Record<Color, { label: string; hex: string; symbol: string }> = {
  red: { label: 'Red', hex: '#d8392f', symbol: '●' },
  green: { label: 'Green', hex: '#1f9d61', symbol: '▲' },
  yellow: { label: 'Yellow', hex: '#f2b21b', symbol: '■' },
  blue: { label: 'Blue', hex: '#2b6fd6', symbol: '◆' },
  purple: { label: 'Purple', hex: '#5b2a96', symbol: '✚' },
  pink: { label: 'Pink', hex: '#f08cc8', symbol: '★' },
};

/** The two pairs in a team game. */
export const TEAMS: readonly (readonly Color[])[] = [
  ['red', partnerOf('red')],
  ['green', partnerOf('green')],
];

export type Names = Record<Color, string>;
/** Which yard photos each colour shows: actresses, actors, or none. */
export type PhotoPrefs = Record<Color, PhotoPreference>;
/** @deprecated Use `PhotoPrefs`. */
export type Genders = PhotoPrefs;

/** Who controls a colour: a person on this device, or a bot of some level. */
export type Seat = 'person' | Level;
export type Seats = Partial<Record<Color, Seat>>;

export const LEVEL_LABEL: Record<Level, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};
