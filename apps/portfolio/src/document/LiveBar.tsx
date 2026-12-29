import { TabBar } from "glisse";
import {
  type AnchorHTMLAttributes,
  type FC,
  type MouseEvent,
  useCallback,
  useSyncExternalStore,
} from "react";
import { useRoute } from "@/router";
import { GlassLink } from "@/shell/GlassLink";
import { Icon } from "@/shell/Icon";
import { goTo } from "./goTo";
import { sectionOf, sections } from "./sections";

const UPRIGHT = matchMedia("(max-width: 760px)");
const words = sections.map(({ path, title }) => ({
  value: path,
  label: title,
  href: path,
}));
const pictures = sections.map(({ path, title, icon }) => ({
  value: path,
  label: title,
  href: path,
  icon: <Icon name={icon} />,
}));

const followUpright = (listener: () => void): (() => void) => {
  UPRIGHT.addEventListener("change", listener);

  return () => UPRIGHT.removeEventListener("change", listener);
};

/** Goes to a section without loading the page again, unless another tab is asked for. */
const SectionLink: FC<AnchorHTMLAttributes<HTMLAnchorElement>> = ({
  href,
  children,
  ...props
}) => {
  const follow = useCallback((event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    void goTo(event.currentTarget.pathname);
  }, []);

  return (
    <a {...props} href={href} onClick={follow}>
      {children}
    </a>
  );
};

/** The bar that the page was written with, once its glass is alive. */
export const LiveBar: FC<{ name: string }> = ({ name }) => {
  const { path } = useRoute();
  const isUpright = useSyncExternalStore(followUpright, () => UPRIGHT.matches);

  return (
    <>
      <a
        className="bar-name"
        href="/"
        aria-current={path === "/" ? "page" : undefined}
      >
        {name}
      </a>
      <TabBar
        className="sections"
        aria-label="Sections"
        items={isUpright ? pictures : words}
        value={sectionOf(path)}
        link={SectionLink}
      />
      <GlassLink
        href={`${path}?view=hangar`}
        data-view="hangar"
        data-icon="only"
        aria-label="3D hangar"
        title="3D hangar"
      >
        <Icon name="hangar" />
      </GlassLink>
    </>
  );
};
