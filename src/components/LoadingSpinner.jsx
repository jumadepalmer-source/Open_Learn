"use client";
import CircularProgress from "@mui/material/CircularProgress";
export default function LoadingSpinner({ size = 16, className }) {
  return (
    <CircularProgress
      aria-hidden="true"
      color="inherit"
      size={size}
      thickness={4}
      className={className}
      sx={{
        flexShrink: 0,
        verticalAlign: "middle",
        "@media (prefers-reduced-motion: reduce)": {
          animation: "none",
          "& .MuiCircularProgress-circle": {
            animation: "none",
            strokeDasharray: "80px, 200px",
            strokeDashoffset: 0,
          },
        },
      }}
    />
  );
}
