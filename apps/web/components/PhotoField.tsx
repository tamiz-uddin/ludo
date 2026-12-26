'use client';

import type { PhotoPreference } from '@ludo/protocol';
import { Segmented } from './Segmented.tsx';

const OPTIONS: { value: PhotoPreference; label: string }[] = [
  { value: 'actresses', label: 'Actresses' },
  { value: 'actors', label: 'Actors' },
  { value: 'none', label: 'No photos' },
];

/**
 * Whose photos appear in a player's yard. This is a photo choice only: it says
 * nothing about the player, and "No photos" shows a plain yard instead.
 */
export function PhotoField({
  label = 'Yard photos',
  ariaLabel,
  name,
  value,
  onChange,
}: {
  label?: string;
  ariaLabel?: string;
  name: string;
  value: PhotoPreference;
  onChange: (photos: PhotoPreference) => void;
}) {
  return (
    <Segmented
      label={label}
      ariaLabel={ariaLabel}
      visibleLabel
      name={name}
      options={OPTIONS}
      value={value}
      onChange={onChange}
    />
  );
}
