import type { MemberProfile, MemberRegistration, Motorcycle } from "@chlat/contracts";

/**
 * Database rows → the contract's member shapes (ADR-014 §8).
 *
 * Photos are never returned, not even their storage keys: a client only
 * learns whether one exists (`hasPhoto`).
 */

/** The `users` + `rider_profiles` columns a member profile needs. */
export const MEMBER_SELECT = {
  id: true,
  phone: true,
  createdAt: true,
  riderProfile: {
    select: {
      fullName: true,
      institution: true,
      studentId: true,
      phoneVerifiedAt: true,
      photoKey: true,
    },
  },
} as const;

export interface MemberRow {
  id: string;
  phone: string | null;
  createdAt: Date;
  riderProfile: {
    fullName: string;
    institution: string;
    studentId: string | null;
    phoneVerifiedAt: Date | null;
    photoKey: string | null;
  } | null;
}

/** The `motorcycles` columns a client may see. */
export const MOTORCYCLE_SELECT = {
  id: true,
  plateIdOriginal: true,
  plateProvince: true,
  brand: true,
  model: true,
  colour: true,
  photoKey: true,
} as const;

export interface MotorcycleRow {
  id: string;
  plateIdOriginal: string;
  plateProvince: string;
  brand: string;
  model: string;
  colour: string;
  photoKey: string | null;
}

/** The `motorcycle_riders` columns (and the motorcycle) a registration needs. */
export const REGISTRATION_SELECT = {
  id: true,
  role: true,
  status: true,
  rejectionReason: true,
  reviewedAt: true,
  createdAt: true,
  motorcycle: { select: MOTORCYCLE_SELECT },
} as const;

export interface RegistrationRow {
  id: string;
  role: MemberRegistration["role"];
  status: MemberRegistration["status"];
  rejectionReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  motorcycle: MotorcycleRow;
}

/**
 * A member's profile.
 *
 * @throws {Error} when the row is not a member (no phone or no rider
 *         profile) — a caller must only pass members.
 */
export function toMemberProfile(row: MemberRow): MemberProfile {
  if (!row.phone || !row.riderProfile) {
    throw new Error(`User ${row.id} is not a member.`);
  }
  return {
    userId: row.id,
    phone: row.phone,
    fullName: row.riderProfile.fullName,
    institution: row.riderProfile.institution,
    studentId: row.riderProfile.studentId,
    phoneVerified: row.riderProfile.phoneVerifiedAt !== null,
    hasPhoto: row.riderProfile.photoKey !== null,
    createdAt: row.createdAt,
  };
}

export function toMotorcycle(row: MotorcycleRow): Motorcycle {
  return {
    id: row.id,
    plateIdOriginal: row.plateIdOriginal,
    plateProvince: row.plateProvince,
    brand: row.brand,
    model: row.model,
    colour: row.colour,
    hasPhoto: row.photoKey !== null,
  };
}

export function toMemberRegistration(row: RegistrationRow): MemberRegistration {
  return {
    id: row.id,
    role: row.role,
    status: row.status,
    motorcycle: toMotorcycle(row.motorcycle),
    rejectionReason: row.rejectionReason,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
  };
}
