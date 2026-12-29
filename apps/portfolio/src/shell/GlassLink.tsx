import { Glass } from "glisse";
import type { AnchorHTMLAttributes, FC } from "react";

/** A link by itself on glass, which gives way under a finger. */
export const GlassLink: FC<AnchorHTMLAttributes<HTMLAnchorElement>> = ({
  children,
  ...props
}) => (
  <Glass interactive className="glass-link">
    <a {...props}>{children}</a>
  </Glass>
);
