import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { SeedService } from './seed.service';

async function bootstrap() {
  process.env.SEED_AUTO_RUN = 'false';

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'error', 'warn'],
  });

  try {
    const seedService = app.get(SeedService);
    await seedService.runSeeds();
    console.log('Project initialization completed');
  } finally {
    await app.close();
  }
}

bootstrap().catch((error) => {
  console.error('Project initialization failed:', error);
  process.exit(1);
});
