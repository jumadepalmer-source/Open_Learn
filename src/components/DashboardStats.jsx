"use client";
import { motion, useReducedMotion } from "framer-motion";
import {
  BookOpen,
  Bookmark,
  Clock3,
  Download,
  FileClock,
  MessageSquare,
} from "lucide-react";

export default function DashboardStats({ stats, staff }) {
  const reduced = useReducedMotion();
  const items = staff
    ? [
        {
          icon: BookOpen,
          label: "Published resources",
          value: stats.resources,
          caption: "Available to your learners",
        },
        {
          icon: FileClock,
          label: "Drafts in progress",
          value: stats.drafts,
          caption: "Materials awaiting publication",
        },
        {
          icon: MessageSquare,
          label: "Open feedback",
          value: stats.feedback,
          caption: stats.feedback
            ? "Awaiting your review"
            : "Nothing awaiting review",
        },
      ]
    : [
        {
          icon: BookOpen,
          label: "Learning resources",
          value: stats.resources,
          caption: `Across ${stats.subjects.toLocaleString()} ${stats.subjects === 1 ? "subject" : "subjects"}`,
        },
        {
          icon: Bookmark,
          label: "Saved for later",
          value: stats.saved,
          caption: "Your personal resource collection",
        },
        {
          icon: Clock3,
          label: "Resources explored",
          value: stats.viewed,
          caption: "Resources you have opened",
        },
      ];
  return (
    <section
      className="dashboard-stats"
      aria-label={staff ? "Library statistics" : "Your learning overview"}
    >
      <dl className="dashboard-stats-container">
        {items.map(({ icon: Icon, label, value, caption }, index) => (
          <motion.div
            className="dashboard-stat"
            key={label}
            initial={reduced ? false : { opacity: 0.5, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduced ? 0 : 0.25,
              delay: reduced ? 0 : index * 0.04,
            }}
          >
            <div>
              <dt>{label}</dt>
              <dd className="dashboard-stat-value">{value.toLocaleString()}</dd>
              <dd className="dashboard-stat-caption">{caption}</dd>
            </div>
            <span className="dashboard-stat-icon" aria-hidden="true">
              <Icon size={20} strokeWidth={1.7} />
            </span>
          </motion.div>
        ))}
      </dl>
    </section>
  );
}
