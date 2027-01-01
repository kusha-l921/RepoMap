import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0B0E14",
        }}
      >
        <svg
          width="180"
          height="180"
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="1"
            y="1"
            width="34"
            height="34"
            rx="3"
            fill="#0B0E14"
            stroke="#263044"
            strokeWidth="1.2"
          />
          <path d="M1 5V1H5" stroke="#38BDF8" strokeWidth="1.4" />
          <path d="M31 35H35V31" stroke="#38BDF8" strokeWidth="1.4" />
          <line
            x1="10"
            y1="10"
            x2="10"
            y2="26"
            stroke="#38BDF8"
            strokeWidth="2.2"
          />
          <path
            d="M10 10H22L25 14L22 18H10"
            stroke="#3B82F6"
            strokeWidth="2.2"
          />
          <path d="M17.5 18L26 26" stroke="#3B82F6" strokeWidth="2.2" />
          <circle cx="10" cy="10" r="2.6" fill="#38BDF8" />
          <circle cx="10" cy="18" r="2.6" fill="#38BDF8" />
          <circle cx="10" cy="26" r="2.6" fill="#38BDF8" />
          <circle cx="25" cy="14" r="2.4" fill="#3B82F6" />
          <circle cx="26" cy="26" r="2.8" fill="#10B981" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
