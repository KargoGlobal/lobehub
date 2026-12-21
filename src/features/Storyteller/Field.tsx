import { Text } from '@lobehub/ui/base-ui';
import type { ReactNode } from 'react';
import { memo } from 'react';

import { styles } from './style';

interface FieldProps {
  children: ReactNode;
  extra?: ReactNode;
  hint?: ReactNode;
  label: ReactNode;
}

/** A labelled control. The label wraps it, so clicking the text focuses the input. */
const Field = memo<FieldProps>(({ children, extra, hint, label }) => (
  <div className={styles.field}>
    <div style={{ alignItems: 'center', display: 'flex', justifyContent: 'space-between' }}>
      <span className={styles.label} style={{ flexShrink: 0 }}>{label}</span>
      {extra}
    </div>
    {children}
    {hint && (
      <Text fontSize={12} type={'secondary'}>
        {hint}
      </Text>
    )}
  </div>
));

Field.displayName = 'StorytellerField';

export default Field;
