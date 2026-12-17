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

import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";

const GAP = 8; // space between icon and tooltip
const EDGE = 8; // minimum distance from the viewport edge

/**
 * Small "i" icon that shows a help text on hover or keyboard focus.
 * Meant to sit inline next to a field label.
 *
 * The tooltip is rendered in a portal with fixed positioning so it is never
 * clipped by a parent with overflow hidden/auto, and it is kept inside the
 * viewport: shifted horizontally near the edges and flipped below the icon
 * when there is no room above.
 */
export function InfoTooltip({ text, maxWidth = 256 }) {
  const triggerRef = useRef(null);
  const tooltipRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState({ top: 0, left: 0, visibility: "hidden" });

  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !tooltipRef.current) return;

    const position = () => {
      const icon = triggerRef.current.getBoundingClientRect();
      const tip = tooltipRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // Centre on the icon, then clamp into the viewport
      let left = icon.left + icon.width / 2 - tip.width / 2;
      left = Math.max(EDGE, Math.min(left, vw - tip.width - EDGE));

      // Prefer above; flip below if it would leave the top of the viewport
      let top = icon.top - tip.height - GAP;
      if (top < EDGE) top = Math.min(icon.bottom + GAP, vh - tip.height - EDGE);

      setStyle({ top, left, visibility: "visible" });
    };

    position();
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [open]);

  return (
    <span className="inline-flex align-middle">
      <button
        ref={triggerRef}
        type="button"
        aria-label={text}
        className="text-muted-foreground hover:text-primary focus:text-primary rounded-full focus:outline-none"
        onClick={(e) => e.preventDefault()}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        <Info size={14} />
      </button>
      {open &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            style={{ ...style, maxWidth: `min(${maxWidth}px, calc(100vw - ${EDGE * 2}px))` }}
            className="pointer-events-none fixed z-[9999] block w-max rounded-md border border-border bg-card px-3 py-2 text-left text-xs font-normal leading-relaxed text-card-foreground shadow-md"
          >
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

export default InfoTooltip;
