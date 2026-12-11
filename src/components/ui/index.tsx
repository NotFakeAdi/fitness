/**
 * Shared UI primitives (Violet Dusk theme). Import from "@/components/ui".
 * Keep feature code on these so the whole app looks and moves the same.
 * Each primitive lives in its own file; this barrel re-exports them all.
 */
export { Button, buttonClass, type ButtonProps } from "./button";
export { Card, CardTitle } from "./card";
export { PageHeader } from "./page-header";
export { inputClass, Input, Textarea, Label, Field, NumberInput, NativeSelect, Switch } from "./inputs";
export { Segmented, Tabs, TabPanel } from "./tabs";
export { Sheet, Confirm } from "./sheet";
export { Menu, Tip } from "./menu";
export { Skeleton, EmptyState, Badge, ProgressBar, AnimatedNumber, Stat } from "./feedback";
export { FadeIn, Collapse } from "./motion";
export { toast, Toaster } from "./toast";
