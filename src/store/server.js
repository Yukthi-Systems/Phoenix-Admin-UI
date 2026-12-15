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

import { atomWithStorage } from "jotai/utils";

export const selectedServersAtom = atomWithStorage(
  "selected_servers",
  null,
  undefined,
  {
    getOnInit: true,
  },
);

// Mailbox migration mode on the Mail Migration page: "MANUAL" or "AUTO".
// Persisted so it survives navigating away (e.g. to Domain Status to lock a
// domain) and page reloads - it used to be page-local state that silently
// reset to Auto on every remount. Defaults to the safe MANUAL mode.
export const migrationModeAtom = atomWithStorage(
  "mail_migration_mode",
  "MANUAL",
  undefined,
  {
    getOnInit: true,
  },
);
