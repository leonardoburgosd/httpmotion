import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest no expone `afterEach` global (globals: false), así que Testing Library no puede
// registrar su limpieza automática. La hacemos explícita para aislar cada prueba.
afterEach(() => {
  cleanup();
});
