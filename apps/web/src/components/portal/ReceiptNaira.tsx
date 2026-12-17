import React from 'react';

interface ReceiptNairaProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
  className?: string;
}

export function ReceiptNaira({ size = 24, className = '', style, ...props }: ReceiptNairaProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
      {...props}
    >
      {/* Receipt paper jagged perimeter */}
      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
      {/* Nigerian Naira (₦) glyph */}
      <path d="M9 7.5v9" />
      <path d="M9 7.5l6 9" />
      <path d="M15 7.5v9" />
      <path d="M7.5 10.5h9" />
      <path d="M7.5 13.5h9" />
    </svg>
  );
}

export default ReceiptNaira;
