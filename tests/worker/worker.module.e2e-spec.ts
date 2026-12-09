import { Test, TestingModule } from '@nestjs/testing';
import { VonageService } from 'src/external-services/vonage/vonage.service';
import { QueuesMetricsRecorderService } from 'src/queues/consumers/queues-metrics-recorder.service';
import { WorkerModule } from 'src/worker.module';

// The Vonage SDK is published as ESM only: it is never loaded here.
jest.mock('@vonage/server-sdk', () => ({ Vonage: jest.fn() }));
jest.mock('@vonage/messages', () => ({ Channels: { SMS: 'sms' } }));

// The worker builds its own module tree (no AppModule): every provider it
// pulls in must resolve, or the worker does not start and no job runs.
describe('WorkerModule', () => {
  let moduleRef: TestingModule;

  afterAll(async () => {
    await moduleRef?.close();
  });

  it('resolves all its dependencies', async () => {
    moduleRef = await Test.createTestingModule({
      imports: [WorkerModule],
    })
      // Needs real BullMQ queues and Redis, both mocked in the tests
      .overrideProvider(QueuesMetricsRecorderService)
      .useValue({})
      // Throws without VONAGE_API_KEY / VONAGE_API_SECRET, unset in the CI
      .overrideProvider(VonageService)
      .useValue({})
      // BullMQ is mocked in the tests and registers no queue: only the queues
      // are stubbed, any other missing dependency still fails the test.
      .useMocker((token) => {
        const isQueue =
          (typeof token === 'string' && token.startsWith('BullQueue_')) ||
          (typeof token === 'function' && token.name === 'Queue');
        return isQueue ? { add: jest.fn(), on: jest.fn() } : undefined;
      })
      .compile();

    expect(moduleRef).toBeDefined();
  });
});
