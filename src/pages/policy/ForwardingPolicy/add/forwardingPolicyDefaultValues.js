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

export const forwardingPolicyDefaultValues = {
  domain_name: "",
  forward_to_emails: [],
  from_emails: [],
  is_active: true,
  // Keep the forwarded mail in the original mailbox too (required by the API).
  // Default on, so a mailbox never silently loses mail.
  keep_original_copy: true,
  policy_description: "",
  policy_name: "",
  subject_contains: [],
};
