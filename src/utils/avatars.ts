import type { AvatarId } from '../shared/types';

export interface DoctorAvatarMeta {
  id: AvatarId;
  label: string;
  title: string;
  imageUrl: string | null;
  accentColor: string;
}

export const HERO_WARD_IMAGE = '/src/assets/images/medpsychic_ward_hero_1797100222355.jpg';

export const DOCTOR_AVATARS: DoctorAvatarMeta[] = [
  {
    id: 'resident',
    label: 'Resident',
    title: 'Ward Resident',
    imageUrl: '/src/assets/images/avatar_resident_teal_1797100222596.jpg',
    accentColor: '#14b8a6',
  },
  {
    id: 'surgeon',
    label: 'Surgeon',
    title: 'Attending Surgeon',
    imageUrl: '/src/assets/images/avatar_surgeon_mint_1797100222314.jpg',
    accentColor: '#10b981',
  },
  {
    id: 'nurse',
    label: 'Triage RN',
    title: 'Triage Specialist',
    imageUrl: '/src/assets/images/avatar_nurse_amber_1797100222421.jpg',
    accentColor: '#f59e0b',
  },
  {
    id: 'chief',
    label: 'Chief MD',
    title: 'Chief of Medicine',
    imageUrl: '/src/assets/images/avatar_chief_crimson_1797100221310.jpg',
    accentColor: '#ef4444',
  },
  {
    id: 'psychic',
    label: 'Diagnostician',
    title: 'Diagnostic Psychic',
    imageUrl: '/src/assets/images/avatar_psychic_violet_1797100223011.jpg',
    accentColor: '#a78bfa',
  },
  {
    id: 'pharmacist',
    label: 'PharmD',
    title: 'Clinical Pharmacist',
    imageUrl: null,
    accentColor: '#38bdf8',
  },
];

export function getAvatarMeta(id: AvatarId): DoctorAvatarMeta {
  return DOCTOR_AVATARS.find((a) => a.id === id) || DOCTOR_AVATARS[0];
}
