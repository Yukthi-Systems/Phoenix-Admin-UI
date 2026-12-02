/*
 * Copyright (C) 2026 Yukthi Systems Private Limited
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3
 * as published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * version 3 along with this program. If not, see
 * <https://www.gnu.org/licenses/>.
 */

// Validation rules for organization branches (details.branches.<id>), shared
// by BranchManager (add / inline-edit a branch), the add/edit organization
// wizards' branches-step and submit checks, the wizards' yup schemas, and the
// organization bulk import - so the rules can't drift between them.
//
// Letters are matched with Unicode classes (\p{L} letters, \p{M} combining
// marks) so non-English names like "São Paulo" or "Zürich" are accepted.

import { COUNTRIES, COUNTRIES_NAME } from "@/constants/countries";

const NAME_RE = /^[\p{L}\p{M}\p{N} &.,'()/#-]+$/u;
const ADDRESS_RE = /^[\p{L}\p{M}\p{N} &.,'()/#:-]+$/u;
const PLACE_RE = /^[\p{L}\p{M} .'-]+$/u; // city / state: no digits or symbols
const HAS_LETTER_RE = /\p{L}/u;
// 3-10 chars, letters/digits with single inner spaces or hyphens, at least
// one digit (covers 560001, 10001-1234, SW1A 1AA, K1A 0B1, ...)
const PINCODE_RE = /^[A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*$/;

const COUNTRY_NAMES = new Set(COUNTRIES_NAME.map((c) => c.value));
const COUNTRY_BY_LOWER_NAME = new Map(
  COUNTRIES_NAME.map((c) => [c.value.toLowerCase(), c.value]),
);
const COUNTRY_BY_ISO = new Map(
  COUNTRIES.map((c) => [c.value.toUpperCase(), c.label]),
);

const str = (value) => String(value ?? "").trim();

// Field-level checks - each returns an error message or null.
export const validateBranchName = (value) => {
  const v = str(value);
  if (!v) return "Branch name is required";
  if (v.length < 2 || v.length > 100)
    return "Branch name must be 2-100 characters";
  if (!HAS_LETTER_RE.test(v)) return "Branch name must contain letters";
  if (!NAME_RE.test(v))
    return "Branch name can only contain letters, numbers, spaces and & . , ' ( ) / # -";
  return null;
};

export const validateAddressLine = (value, { required, label }) => {
  const v = str(value);
  if (!v) return required ? `${label} is required` : null;
  if (v.length < 3 || v.length > 200)
    return `${label} must be 3-200 characters`;
  if (!/[\p{L}\p{N}]/u.test(v))
    return `${label} must contain letters or numbers`;
  if (!ADDRESS_RE.test(v))
    return `${label} can only contain letters, numbers, spaces and & . , ' ( ) / # : -`;
  return null;
};

export const validatePlace = (value, label) => {
  const v = str(value);
  if (!v) return `${label} is required`;
  if (v.length < 2 || v.length > 100)
    return `${label} must be 2-100 characters`;
  if (!HAS_LETTER_RE.test(v) || !PLACE_RE.test(v))
    return `${label} can only contain letters, spaces and . ' -`;
  return null;
};

export const validateCountry = (value) => {
  const v = str(value);
  if (!v) return "Country is required";
  if (!COUNTRY_NAMES.has(v)) return "Select a country from the list";
  return null;
};

export const validatePincode = (value) => {
  const v = str(value);
  if (!v) return "Zip code / Pincode is required";
  if (v.length < 3 || v.length > 10)
    return "Zip code / Pincode must be 3-10 characters";
  if (!PINCODE_RE.test(v) || !/\d/.test(v))
    return "Enter a valid zip code / pincode (e.g. 560001, 10001-1234, SW1A 1AA)";
  return null;
};

/** First error for a single branch, or null if it's valid. */
export const getBranchError = (branch) =>
  validateBranchName(branch?.name) ||
  validateAddressLine(branch?.address_one, {
    required: true,
    label: "Address line 1",
  }) ||
  validateAddressLine(branch?.address_two, {
    required: false,
    label: "Address line 2",
  }) ||
  validatePlace(branch?.city, "City") ||
  validatePlace(branch?.state, "State / Province") ||
  validateCountry(branch?.country) ||
  validatePincode(branch?.pincode);

/**
 * First error across the form's details.branches map, prefixed with the
 * branch name so the user knows which row to fix, or null if all are valid.
 * Pass `branchKeys` to check only live rows (removed branches linger in the
 * map as undefined); without it every non-empty value is checked.
 */
export const getBranchesError = (branches = {}, branchKeys) => {
  const ids = branchKeys ?? Object.keys(branches || {});
  for (const id of ids) {
    const branch = branches?.[id];
    if (!branch) continue;
    const error = getBranchError(branch);
    if (error) {
      const name = str(branch.name);
      return name ? `Branch "${name}": ${error}` : error;
    }
  }
  return null;
};

/**
 * For bulk import: map a typed country to the canonical name the wizard's
 * dropdown uses - accepts the exact name (any case) or a 2-letter ISO code
 * ("IN", "US"). Throws if it can't be matched.
 */
export const normalizeImportCountry = (value) => {
  const v = str(value);
  if (!v) throw new Error("Country is required");
  const byName = COUNTRY_BY_LOWER_NAME.get(v.toLowerCase());
  if (byName) return byName;
  const isoLabel = COUNTRY_BY_ISO.get(v.toUpperCase());
  if (isoLabel && COUNTRY_NAMES.has(isoLabel)) return isoLabel;
  throw new Error(
    `Unknown country "${v}" - use the full country name (e.g. India, United States) or a 2-letter code (IN, US)`,
  );
};
