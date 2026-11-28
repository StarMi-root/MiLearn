import type React from 'react';

type CommonProps = React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
  className?: string;
  children?: React.ReactNode;
  slot?: string;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'md-filled-button': CommonProps & Record<string, unknown>;
      'md-outlined-button': CommonProps & Record<string, unknown>;
      'md-text-button': CommonProps & Record<string, unknown>;
      'md-fab': CommonProps & Record<string, unknown>;
      'md-icon-button': CommonProps & Record<string, unknown>;
      'md-icon': CommonProps & Record<string, unknown>;
      'md-outlined-text-field': CommonProps & Record<string, unknown>;
      'md-switch': CommonProps & Record<string, unknown>;
      'md-linear-progress': CommonProps & Record<string, unknown>;
      'md-circular-progress': CommonProps & Record<string, unknown>;
      'md-outlined-select': CommonProps & Record<string, unknown>;
      'md-select-option': CommonProps & Record<string, unknown>;
      'md-divider': CommonProps & Record<string, unknown>;
    }
  }
}

declare module '*.css';
declare module '*?url' {
  const src: string;
  export default src;
}
