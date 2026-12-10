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

// Every organization contact needs at least one way to reach them - a phone
// number or an email (or both). Shared by ContactManager (add / inline-edit
// a contact) and the add/edit organization wizards' contacts-step and submit
// checks, so the rule can't drift between them.

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const CONTACT_PHONE_OR_EMAIL_MESSAGE =
  "Each contact needs at least a phone number or an email";

// Digits only with an optional leading "+" (no spaces/dashes) - the same
// format the org validation schemas enforce on submit.
export const CONTACT_PHONE_REGEX = /^\+?\d{1,15}$/;
export const CONTACT_PHONE_FORMAT_MESSAGE =
  "phone number must be digits only with an optional leading + (e.g. +919876543210) - no spaces or dashes";

/** Error for a contact's phone, or null if it's empty or valid. */
export const getContactPhoneError = (contact) => {
  const phone = String(contact?.phone ?? "").trim();
  if (!phone || CONTACT_PHONE_REGEX.test(phone)) return null;
  return CONTACT_PHONE_FORMAT_MESSAGE;
};

export const contactHasPhoneOrEmail = (contact) =>
  !!(
    String(contact?.phone ?? "").trim() || String(contact?.email ?? "").trim()
  );

/**
 * Returns an error message for the first invalid contact, or null if all are
 * valid. `contacts` is the form's details.contact_info map; only the ids in
 * `contactKeys` are checked (removed contacts linger in the map as undefined).
 */
export const getContactsError = (contacts = {}, contactKeys = []) => {
  for (const id of contactKeys) {
    const contact = contacts?.[id];
    if (!contact) continue;
    const label = contact.name?.trim()
      ? `"${contact.name.trim()}"`
      : "A contact";
    if (!contact.name?.trim()) return "Contact name is required";
    if (!contactHasPhoneOrEmail(contact)) {
      return `${label} needs at least a phone number or an email`;
    }
    if (getContactPhoneError(contact)) {
      return `${label}: ${CONTACT_PHONE_FORMAT_MESSAGE}`;
    }
    const email = String(contact.email ?? "").trim();
    if (email && !EMAIL_REGEX.test(email)) {
      return `${label} has an invalid email address`;
    }
  }
  return null;
};
