/* eslint-disable react-refresh/only-export-components -- This compatibility module exports a component proxy and companion transition component. */
import { Fragment, forwardRef, type ElementType, type ReactNode } from "react";

const MOTION_ONLY_PROPS = new Set([
  "animate",
  "custom",
  "exit",
  "initial",
  "layout",
  "transition",
  "variants",
  "viewport",
  "whileHover",
  "whileInView",
  "whileTap",
]);

function stripMotionProps(props: Record<string, unknown>) {
  const cleanProps: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(props)) {
    if (!MOTION_ONLY_PROPS.has(key)) {
      cleanProps[key] = value;
    }
  }

  return cleanProps;
}

function createMotionElement(Tag: ElementType) {
  return forwardRef<HTMLElement, Record<string, unknown>>(function MotionLiteElement(props, ref) {
    const cleanProps = stripMotionProps(props);
    return <Tag ref={ref} {...cleanProps} />;
  });
}

export const motion = {
  a: createMotionElement("a"),
  button: createMotionElement("button"),
  div: createMotionElement("div"),
  h1: createMotionElement("h1"),
  h2: createMotionElement("h2"),
  h3: createMotionElement("h3"),
  h4: createMotionElement("h4"),
  img: createMotionElement("img"),
  p: createMotionElement("p"),
  section: createMotionElement("section"),
  span: createMotionElement("span"),
};

export function AnimatePresence({ children }: { children: ReactNode }) {
  return <Fragment>{children}</Fragment>;
}
