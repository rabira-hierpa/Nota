"use client";

import type { ReactNode } from "react";
import { useAboutStore } from "@/features/notes/stores/about-store";
import type { LinkId } from "@shared/types/about";

interface AboutLinkProps {
  link: LinkId;
  children: ReactNode;
  className?: string;
}

/**
 * A link to a web page, drawn as a button: the app never navigates away, so
 * main opens the page in the browser (`openLink`).
 */
export function AboutLink({ link, children, className = "" }: AboutLinkProps) {
  const openLink = useAboutStore((state) => state.openLink);
  return (
    <button
      type="button"
      onClick={() => void openLink(link)}
      className={`cursor-pointer text-left text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent ${className}`}
    >
      {children}
    </button>
  );
}
