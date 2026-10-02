import { SetMetadata } from '@nestjs/common';

export const ALLOW_WITHOUT_ROLE_KEY = 'allowWithoutRole';

// Una cuenta sin rol también puede usar la ruta (solo complete-registration y logout, RF-33).
export const AllowWithoutRole = () => SetMetadata(ALLOW_WITHOUT_ROLE_KEY, true);
