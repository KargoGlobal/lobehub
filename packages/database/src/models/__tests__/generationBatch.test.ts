// @vitest-environment node
import { ASYNC_TASK_TIMEOUT } from '@lobechat/business-config/server';
import type { GenerationConfig } from '@lobechat/types';
import { AsyncTaskStatus, AsyncTaskType } from '@lobechat/types';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getTestDB } from '../../core/getTestDB';
import type { NewGenerationBatch } from '../../schemas';
import {
  asyncTasks,
  generationBatches,
  generations,
  generationTopics,
  users,
  workspaces,
} from '../../schemas';
import type { LobeChatDatabase } from '../../type';
import { GenerationBatchModel } from '../generationBatch';

const serverDB: LobeChatDatabase = await getTestDB();

// Mock FileService
const mockGetFullFileUrl = vi.fn();
vi.mock('@/server/services/file', () => ({
  FileService: vi.fn().mockImplementation(() => ({
    getFullFileUrl: mockGetFullFileUrl,
  })),
}));

// Mock GenerationModel
const mockTransformGeneration = vi.fn();
vi.mock('../generation', () => ({
  GenerationModel: vi.fn().mockImplementation(() => ({
    transformGeneration: mockTransformGeneration,
  })),
}));

const userId = 'generation-batch-test-user-id';
const otherUserId = 'other-user-id';
const workspaceId = 'generation-batch-workspace';
const generationBatchModel = new GenerationBatchModel(serverDB, userId);

// Test data
const testTopic = {
  id: 'test-topic-id',
  userId,
  title: 'Test Generation Topic',
  coverUrl: null,
};

const testBatch: NewGenerationBatch = {
  userId, // Required by schema, but will be overridden by model
  generationTopicId: 'test-topic-id',
  provider: 'test-provider',
  model: 'test-model',
  prompt: 'Test prompt for image generation',
  width: 1024,
  height: 1024,
  config: {
    prompt: 'Test prompt for image generation',
    imageUrls: ['image1.jpg', 'image2.jpg'],
    width: 1024,
    height: 1024,
  } as GenerationConfig,
};

const testGeneration = {
  id: 'test-gen-id',
  generationBatchId: 'test-batch-id',
  asyncTaskId: null, // Use null instead of invalid foreign key
  fileId: null, // Use null instead of invalid foreign key
  seed: 12345,
  asset: {
    type: 'image',
    url: 'asset-url.jpg',
    thumbnailUrl: 'thumbnail-url.jpg',
    width: 1024,
    height: 1024,
  },
  userId,
};

beforeEach(async () => {
  // Clear all mocks
  vi.clearAllMocks();

  // Setup mock return values
  mockGetFullFileUrl.mockImplementation((url: string) => `https://example.com/${url}`);
  mockTransformGeneration.mockResolvedValue({
    id: testGeneration.id,
    asset: {
      url: 'https://example.com/asset-url.jpg',
      thumbnailUrl: 'https://example.com/thumbnail-url.jpg',
      width: 1024,
      height: 1024,
    },
    seed: testGeneration.seed,
    createdAt: new Date(),
    asyncTaskId: testGeneration.asyncTaskId,
    task: {
      id: testGeneration.asyncTaskId,
      status: AsyncTaskStatus.Success,
    },
  });

  // Clear database and create test users
  await serverDB.delete(users);
  await serverDB.insert(users).values([{ id: userId }, { id: otherUserId }]);
  await serverDB.insert(workspaces).values({
    id: workspaceId,
    name: 'Generation Batch Workspace',
    primaryOwnerId: userId,
    slug: workspaceId,
  });

  // Create test topic
  await serverDB.insert(generationTopics).values(testTopic);
});

afterEach(async () => {
  // Clean up database
  await serverDB.delete(users);
});

describe('GenerationBatchModel', () => {
  describe('create', () => {
    it('should create a new generation batch', async () => {
      const result = await generationBatchModel.create(testBatch);

      expect(result.id).toBeDefined();
      expect(result).toMatchObject({
        ...testBatch,
        userId,
      });

      // Verify in database
      const dbBatch = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, result.id),
      });
      expect(dbBatch).toMatchObject({
        ...testBatch,
        userId,
      });
    });

    it('should automatically set userId when creating batch', async () => {
      // Create batch data without userId to test auto-assignment
      const batchWithoutUserId = {
        generationTopicId: 'test-topic-id',
        provider: 'test-provider',
        model: 'test-model',
        prompt: 'Test prompt for image generation',
        width: 1024,
        height: 1024,
        config: {
          prompt: 'Test prompt for image generation',
          imageUrls: ['image1.jpg', 'image2.jpg'],
          width: 1024,
          height: 1024,
        } as GenerationConfig,
      };

      const result = await generationBatchModel.create(batchWithoutUserId as NewGenerationBatch);

      expect(result.userId).toBe(userId);
    });
  });

  describe('findById', () => {
    it('should find a generation batch by id', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      const result = await generationBatchModel.findById(createdBatch.id);

      expect(result).toMatchObject({
        id: createdBatch.id,
        ...testBatch,
        userId,
      });
    });

    it('should return undefined for non-existent batch', async () => {
      const result = await generationBatchModel.findById('non-existent-id');
      expect(result).toBeUndefined();
    });

    it('should NOT find batches from other users', async () => {
      // Create batch for other user
      const [otherUserBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId: otherUserId })
        .returning();

      const result = await generationBatchModel.findById(otherUserBatch.id);
      expect(result).toBeUndefined();
    });
  });

  describe('findByTopicId', () => {
    it('should find batches by topic id', async () => {
      // Create multiple batches for the topic with explicit timestamps
      const oldDate = new Date('2024-01-01T10:00:00Z');
      const newDate = new Date('2024-01-02T10:00:00Z');

      const batch1 = { ...testBatch, prompt: 'First batch', userId, createdAt: oldDate };
      const batch2 = { ...testBatch, prompt: 'Second batch', userId, createdAt: newDate };

      await serverDB.insert(generationBatches).values([batch1, batch2]);

      const results = await generationBatchModel.findByTopicId(testTopic.id);

      expect(results).toHaveLength(2);
      expect(results[0].prompt).toBe('Second batch'); // Latest first (desc order)
      expect(results[1].prompt).toBe('First batch');
    });

    it('should only return batches for current user', async () => {
      // Create batches for both users
      await serverDB.insert(generationBatches).values([
        { ...testBatch, userId, prompt: 'User batch' },
        { ...testBatch, userId: otherUserId, prompt: 'Other user batch' },
      ]);

      const results = await generationBatchModel.findByTopicId(testTopic.id);

      expect(results).toHaveLength(1);
      expect(results[0].prompt).toBe('User batch');
    });

    it('should return empty array when no batches exist for topic', async () => {
      const results = await generationBatchModel.findByTopicId('non-existent-topic');
      expect(results).toHaveLength(0);
    });

    it('should not return batches from another member private workspace topic', async () => {
      await serverDB.insert(generationTopics).values({
        id: 'private-topic-in-workspace',
        title: 'Private Workspace Topic',
        type: 'image',
        userId,
        visibility: 'private',
        workspaceId,
      });
      await serverDB.insert(generationBatches).values({
        ...testBatch,
        id: 'private-topic-batch',
        generationTopicId: 'private-topic-in-workspace',
        userId,
        workspaceId,
      });

      const otherMemberModel = new GenerationBatchModel(serverDB, otherUserId, workspaceId);
      const results = await otherMemberModel.findByTopicId('private-topic-in-workspace');

      expect(results).toHaveLength(0);
    });
  });

  describe('findByTopicIdWithGenerations', () => {
    it('should find batches with their generations', async () => {
      // Create batch
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      // Create generations for the batch
      await serverDB.insert(generations).values([
        { ...testGeneration, generationBatchId: createdBatch.id },
        { ...testGeneration, id: 'gen2', generationBatchId: createdBatch.id },
      ]);

      const results = await generationBatchModel.findByTopicIdWithGenerations(testTopic.id);

      expect(results).toHaveLength(1);
      expect(results[0].generations).toHaveLength(2);
      // Generations are ordered by createdAt ASC, then by id ASC
      // Since both have same createdAt, 'gen2' comes before 'test-gen-id' alphabetically
      expect(results[0].generations[0].id).toBe('gen2');
    });

    it('should order generations by createdAt and id', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      // Create generations with different timestamps
      const oldDate = new Date('2024-01-01');
      const newDate = new Date('2024-01-02');

      await serverDB.insert(generations).values([
        {
          ...testGeneration,
          id: 'gen-new',
          generationBatchId: createdBatch.id,
          createdAt: newDate,
        },
        {
          ...testGeneration,
          id: 'gen-old',
          generationBatchId: createdBatch.id,
          createdAt: oldDate,
        },
      ]);

      const results = await generationBatchModel.findByTopicIdWithGenerations(testTopic.id);

      expect(results[0].generations[0].id).toBe('gen-old');
      expect(results[0].generations[1].id).toBe('gen-new');
    });

    it('should NOT include generations from other users', async () => {
      // Create batch for current user
      const [userBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      // Create batch for other user
      const [otherBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId: otherUserId })
        .returning();

      // Create generations for both batches
      await serverDB.insert(generations).values([
        { ...testGeneration, generationBatchId: userBatch.id, userId },
        {
          ...testGeneration,
          id: 'other-gen',
          generationBatchId: otherBatch.id,
          userId: otherUserId,
        },
      ]);

      const results = await generationBatchModel.findByTopicIdWithGenerations(testTopic.id);

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe(userBatch.id);
    });

    it('should not include batches when the parent workspace topic is private to another member', async () => {
      await serverDB.insert(generationTopics).values({
        id: 'private-topic-with-generations',
        title: 'Private Topic with Generations',
        type: 'image',
        userId,
        visibility: 'private',
        workspaceId,
      });
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          id: 'private-topic-with-generations-batch',
          generationTopicId: 'private-topic-with-generations',
          userId,
          workspaceId,
        })
        .returning();
      await serverDB.insert(generations).values({
        ...testGeneration,
        generationBatchId: createdBatch.id,
        userId,
        workspaceId,
      });

      const otherMemberModel = new GenerationBatchModel(serverDB, otherUserId, workspaceId);
      const results = await otherMemberModel.findByTopicIdWithGenerations(
        'private-topic-with-generations',
      );

      expect(results).toHaveLength(0);
    });
  });

  describe('queryGenerationBatchesByTopicIdWithGenerations', () => {
    it('should return transformed batches with generations', async () => {
      // Create batch
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      // Create generation
      await serverDB
        .insert(generations)
        .values([{ ...testGeneration, generationBatchId: createdBatch.id }]);

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        id: createdBatch.id,
        provider: testBatch.provider,
        model: testBatch.model,
        prompt: testBatch.prompt,
        width: testBatch.width,
        height: testBatch.height,
        generations: expect.any(Array),
      });

      // Verify FileService was called for config imageUrls
      expect(mockGetFullFileUrl).toHaveBeenCalledWith('image1.jpg');
      expect(mockGetFullFileUrl).toHaveBeenCalledWith('image2.jpg');

      // Verify GenerationModel.transformGeneration was called
      expect(mockTransformGeneration).toHaveBeenCalledTimes(1);
    });

    describe('stale async task rescue', () => {
      it('resolves a Pending task older than the timeout before transforming (read-time rescue)', async () => {
        const [createdBatch] = await serverDB
          .insert(generationBatches)
          .values({ ...testBatch, userId })
          .returning();

        const staleCreatedAt = new Date(Date.now() - ASYNC_TASK_TIMEOUT - 60_000);
        const [staleTask] = await serverDB
          .insert(asyncTasks)
          .values({
            createdAt: staleCreatedAt,
            status: AsyncTaskStatus.Pending,
            type: AsyncTaskType.ImageGeneration,
            userId,
          })
          .returning();

        await serverDB.insert(generations).values({
          ...testGeneration,
          asyncTaskId: staleTask.id,
          generationBatchId: createdBatch.id,
          id: 'stale-gen',
        });

        await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(testTopic.id);

        // transformGeneration must see the already-rescued task, not the stale
        // Pending row that was in the database before this read.
        const call = mockTransformGeneration.mock.calls.find(([gen]) => gen.id === 'stale-gen');
        expect(call?.[0].asyncTask).toMatchObject({ status: AsyncTaskStatus.Error });

        // And the sweep actually persisted, not just an in-memory patch.
        const [reloaded] = await serverDB
          .select()
          .from(asyncTasks)
          .where(eq(asyncTasks.id, staleTask.id));
        expect(reloaded.status).toBe(AsyncTaskStatus.Error);
      });

      it('still shows a slow clip as being made while the provider works on it', async () => {
        const [createdBatch] = await serverDB
          .insert(generationBatches)
          .values({ ...testBatch, userId })
          .returning();
        const [slowTask] = await serverDB
          .insert(asyncTasks)
          .values({
            createdAt: new Date(Date.now() - ASYNC_TASK_TIMEOUT - 60_000),
            inferenceId: 'provider-job',
            status: AsyncTaskStatus.Processing,
            type: AsyncTaskType.VideoGeneration,
            userId,
          })
          .returning();
        await serverDB.insert(generations).values({
          ...testGeneration,
          asyncTaskId: slowTask.id,
          generationBatchId: createdBatch.id,
          id: 'slow-gen',
        });

        await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(testTopic.id);

        const call = mockTransformGeneration.mock.calls.find(([gen]) => gen.id === 'slow-gen');
        expect(call?.[0].asyncTask).toMatchObject({ status: AsyncTaskStatus.Processing });
      });

      it('leaves a fresh Pending task untouched', async () => {
        const [createdBatch] = await serverDB
          .insert(generationBatches)
          .values({ ...testBatch, userId })
          .returning();

        const [freshTask] = await serverDB
          .insert(asyncTasks)
          .values({
            createdAt: new Date(),
            status: AsyncTaskStatus.Pending,
            type: AsyncTaskType.ImageGeneration,
            userId,
          })
          .returning();

        await serverDB.insert(generations).values({
          ...testGeneration,
          asyncTaskId: freshTask.id,
          generationBatchId: createdBatch.id,
          id: 'fresh-gen',
        });

        await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(testTopic.id);

        const call = mockTransformGeneration.mock.calls.find(([gen]) => gen.id === 'fresh-gen');
        expect(call?.[0].asyncTask).toMatchObject({ status: AsyncTaskStatus.Pending });

        const [reloaded] = await serverDB
          .select()
          .from(asyncTasks)
          .where(eq(asyncTasks.id, freshTask.id));
        expect(reloaded.status).toBe(AsyncTaskStatus.Pending);
      });

      it('leaves a stale but already-terminal task untouched', async () => {
        const [createdBatch] = await serverDB
          .insert(generationBatches)
          .values({ ...testBatch, userId })
          .returning();

        const staleCreatedAt = new Date(Date.now() - ASYNC_TASK_TIMEOUT - 60_000);
        const [successTask] = await serverDB
          .insert(asyncTasks)
          .values({
            createdAt: staleCreatedAt,
            status: AsyncTaskStatus.Success,
            type: AsyncTaskType.ImageGeneration,
            userId,
          })
          .returning();

        await serverDB.insert(generations).values({
          ...testGeneration,
          asyncTaskId: successTask.id,
          generationBatchId: createdBatch.id,
          id: 'done-gen',
        });

        await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(testTopic.id);

        const [reloaded] = await serverDB
          .select()
          .from(asyncTasks)
          .where(eq(asyncTasks.id, successTask.id));
        expect(reloaded.status).toBe(AsyncTaskStatus.Success);
      });
    });

    it('should transform config imageUrls through FileService', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: { imageUrls: ['url1.jpg', 'url2.jpg'] },
        })
        .returning();

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({
        imageUrls: ['https://example.com/url1.jpg', 'https://example.com/url2.jpg'],
      });
    });

    it('should transform single config imageUrl through FileService', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: { imageUrl: 'single-image.jpg', prompt: 'test prompt' },
        })
        .returning();

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({
        imageUrl: 'https://example.com/single-image.jpg',
        prompt: 'test prompt',
      });
    });

    it('should transform both imageUrl and imageUrls when both are present', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: {
            imageUrl: 'single-image.jpg',
            imageUrls: ['url1.jpg', 'url2.jpg'],
            prompt: 'test prompt',
          },
        })
        .returning();

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({
        imageUrl: 'https://example.com/single-image.jpg',
        imageUrls: ['https://example.com/url1.jpg', 'https://example.com/url2.jpg'],
        prompt: 'test prompt',
      });
    });

    it('should transform config endImageUrl through FileService', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: { endImageUrl: 'end-frame.jpg', prompt: 'test video prompt' },
        })
        .returning();

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({
        endImageUrl: 'https://example.com/end-frame.jpg',
        prompt: 'test video prompt',
      });
      expect(mockGetFullFileUrl).toHaveBeenCalledWith('end-frame.jpg');
    });

    it('should transform config with both imageUrl and endImageUrl through FileService', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: {
            imageUrl: 'start-frame.jpg',
            endImageUrl: 'end-frame.jpg',
            prompt: 'test video prompt',
          },
        })
        .returning();

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({
        imageUrl: 'https://example.com/start-frame.jpg',
        endImageUrl: 'https://example.com/end-frame.jpg',
        prompt: 'test video prompt',
      });
      expect(mockGetFullFileUrl).toHaveBeenCalledWith('start-frame.jpg');
      expect(mockGetFullFileUrl).toHaveBeenCalledWith('end-frame.jpg');
    });

    it('should transform edit-tool image fields (mask_url, model_image, garment_image) through FileService', async () => {
      await serverDB.insert(generationBatches).values({
        ...testBatch,
        userId,
        config: {
          garment_image: 'files/pants.png',
          imageUrl: 'files/pants.png',
          mask_url: 'files/mask.png',
          model_image: 'files/person.png',
          prompt: 'Try on (bottoms)',
        } as any,
      });

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({
        garment_image: 'https://example.com/files/pants.png',
        imageUrl: 'https://example.com/files/pants.png',
        mask_url: 'https://example.com/files/mask.png',
        model_image: 'https://example.com/files/person.png',
        prompt: 'Try on (bottoms)',
      });
      expect(mockGetFullFileUrl).toHaveBeenCalledWith('files/mask.png');
      expect(mockGetFullFileUrl).toHaveBeenCalledWith('files/person.png');
    });

    it('should expand talking-performer inputs (audioUrl, videoUrl) and keep the disclosure marker', async () => {
      await serverDB.insert(generationBatches).values({
        ...testBatch,
        userId,
        config: {
          audioUrl: 'generations/audio/vo.mp3',
          disclosure: 'synthetic_performer',
          prompt: 'Ad voice',
          videoUrl: 'files/take.mp4',
        } as any,
      });

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({
        audioUrl: 'https://example.com/generations/audio/vo.mp3',
        disclosure: 'synthetic_performer',
        prompt: 'Ad voice',
        videoUrl: 'https://example.com/files/take.mp4',
      });
    });

    it('should handle config without imageUrls', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: { otherField: 'value' },
        })
        .returning();

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results[0].config).toEqual({ otherField: 'value' });
      expect(mockGetFullFileUrl).not.toHaveBeenCalled();
    });

    it('should return empty array when no batches exist', async () => {
      const results =
        await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
          'non-existent-topic',
        );
      expect(results).toHaveLength(0);
    });

    it('should handle batches without generations', async () => {
      await serverDB.insert(generationBatches).values({ ...testBatch, userId });

      const results = await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(
        testTopic.id,
      );

      expect(results).toHaveLength(1);
      expect(results[0].generations).toHaveLength(0);
    });
  });

  describe('delete', () => {
    it('should delete a generation batch and return batch data with thumbnail URLs', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      // Create generation with thumbnail URL
      await serverDB.insert(generations).values({
        ...testGeneration,
        generationBatchId: createdBatch.id,
        asset: {
          type: 'image',
          url: 'asset-url.jpg',
          thumbnailUrl: 'thumbnail-url.jpg',
          width: 1024,
          height: 1024,
        },
      });

      const result = await generationBatchModel.delete(createdBatch.id);

      // Verify return value structure
      expect(result).toBeDefined();
      expect(result!.deletedBatch).toMatchObject({
        id: createdBatch.id,
        ...testBatch,
        userId,
      });
      expect(result!.filesToDelete).toEqual(['asset-url.jpg', 'thumbnail-url.jpg']);

      // Verify batch was actually deleted from database
      const deletedBatch = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, createdBatch.id),
      });
      expect(deletedBatch).toBeUndefined();
    });

    it('should delete a video generation batch and collect all asset URLs', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      await serverDB.insert(generations).values({
        ...testGeneration,
        generationBatchId: createdBatch.id,
        asset: {
          coverUrl: 'cover.jpg',
          duration: 5,
          height: 720,
          thumbnailUrl: 'thumbnail.jpg',
          type: 'video',
          url: 'video.mp4',
          width: 1280,
        },
      });

      const result = await generationBatchModel.delete(createdBatch.id);

      expect(result).toBeDefined();
      expect(result!.filesToDelete).toHaveLength(3);
      expect(result!.filesToDelete).toContain('video.mp4');
      expect(result!.filesToDelete).toContain('thumbnail.jpg');
      expect(result!.filesToDelete).toContain('cover.jpg');

      const deletedBatch = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, createdBatch.id),
      });
      expect(deletedBatch).toBeUndefined();
    });

    it('should collect multiple thumbnail URLs from multiple generations', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      // Create multiple generations with different thumbnail URLs
      await serverDB.insert(generations).values([
        {
          ...testGeneration,
          id: 'gen1',
          generationBatchId: createdBatch.id,
          asset: {
            type: 'image',
            url: 'asset1.jpg',
            thumbnailUrl: 'thumbnail1.jpg',
            width: 1024,
            height: 1024,
          },
        },
        {
          ...testGeneration,
          id: 'gen2',
          generationBatchId: createdBatch.id,
          asset: {
            type: 'image',
            url: 'asset2.jpg',
            thumbnailUrl: 'thumbnail2.jpg',
            width: 1024,
            height: 1024,
          },
        },
      ]);

      const result = await generationBatchModel.delete(createdBatch.id);

      expect(result).toBeDefined();
      expect(result!.filesToDelete).toHaveLength(4);
      expect(result!.filesToDelete).toContain('asset1.jpg');
      expect(result!.filesToDelete).toContain('thumbnail1.jpg');
      expect(result!.filesToDelete).toContain('asset2.jpg');
      expect(result!.filesToDelete).toContain('thumbnail2.jpg');
    });

    it('should return empty thumbnail URLs when no generations have thumbnails', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      const result = await generationBatchModel.delete(createdBatch.id);

      expect(result).toBeDefined();
      expect(result!.deletedBatch.id).toBe(createdBatch.id);
      expect(result!.filesToDelete).toEqual([]);
    });

    it('should return undefined when trying to delete non-existent batch', async () => {
      const result = await generationBatchModel.delete('non-existent-id');
      expect(result).toBeUndefined();
    });

    it('should return undefined when trying to delete batch from other user', async () => {
      // Create batch for other user
      const [otherUserBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId: otherUserId })
        .returning();

      // Try to delete using current user's model
      const result = await generationBatchModel.delete(otherUserBatch.id);
      expect(result).toBeUndefined();

      // Verify batch still exists
      const stillExists = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, otherUserBatch.id),
      });
      expect(stillExists).toBeDefined();
    });

    it('should not delete a batch from another member private workspace topic', async () => {
      await serverDB.insert(generationTopics).values({
        id: 'private-topic-delete',
        title: 'Private Topic Delete',
        type: 'image',
        userId,
        visibility: 'private',
        workspaceId,
      });
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          id: 'private-topic-delete-batch',
          generationTopicId: 'private-topic-delete',
          userId,
          workspaceId,
        })
        .returning();

      const otherMemberModel = new GenerationBatchModel(serverDB, otherUserId, workspaceId);
      const result = await otherMemberModel.delete(createdBatch.id);

      expect(result).toBeUndefined();
      const stillExists = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, createdBatch.id),
      });
      expect(stillExists).toBeDefined();
    });
  });

  describe('setApprovalStatus', () => {
    it('defaults a new batch to pending', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      expect(createdBatch.approvalStatus).toBe('pending');
    });

    it('updates the approval status', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      const result = await generationBatchModel.setApprovalStatus(createdBatch.id, 'approved');

      expect(result?.approvalStatus).toBe('approved');

      const dbBatch = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, createdBatch.id),
      });
      expect(dbBatch?.approvalStatus).toBe('approved');
    });

    it('returns undefined for a non-existent batch', async () => {
      const result = await generationBatchModel.setApprovalStatus('non-existent-id', 'approved');
      expect(result).toBeUndefined();
    });

    it('does NOT update batches belonging to other users', async () => {
      const [otherUserBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId: otherUserId })
        .returning();

      const result = await generationBatchModel.setApprovalStatus(otherUserBatch.id, 'approved');

      expect(result).toBeUndefined();
      const stillPending = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, otherUserBatch.id),
      });
      expect(stillPending?.approvalStatus).toBe('pending');
    });

    it('lets any workspace member update a shared batch', async () => {
      await serverDB.insert(generationTopics).values({
        id: 'workspace-topic-for-approval',
        title: 'Workspace Topic',
        type: 'image',
        userId,
        workspaceId,
      });
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          generationTopicId: 'workspace-topic-for-approval',
          userId,
          workspaceId,
        })
        .returning();

      const otherMemberModel = new GenerationBatchModel(serverDB, otherUserId, workspaceId);
      const result = await otherMemberModel.setApprovalStatus(createdBatch.id, 'changesRequested');

      expect(result?.approvalStatus).toBe('changesRequested');
    });
  });

  describe('user isolation security tests', () => {
    it('should enforce user data isolation across all methods', async () => {
      // Create batches for both users with same topic
      const userBatch = { ...testBatch, userId };
      const otherUserBatch = { ...testBatch, userId: otherUserId };

      const [userBatchCreated] = await serverDB
        .insert(generationBatches)
        .values(userBatch)
        .returning();

      const [otherUserBatchCreated] = await serverDB
        .insert(generationBatches)
        .values(otherUserBatch)
        .returning();

      // Test findById isolation
      const foundUserBatch = await generationBatchModel.findById(userBatchCreated.id);
      const foundOtherBatch = await generationBatchModel.findById(otherUserBatchCreated.id);

      expect(foundUserBatch).toBeDefined();
      expect(foundOtherBatch).toBeUndefined(); // Should not find other user's batch

      // Test findByTopicId isolation
      const topicBatches = await generationBatchModel.findByTopicId(testTopic.id);
      expect(topicBatches).toHaveLength(1);
      expect(topicBatches[0].id).toBe(userBatchCreated.id);

      // Test delete isolation - should not affect other user's data
      await generationBatchModel.delete(otherUserBatchCreated.id);
      const otherUserBatchStillExists = await serverDB.query.generationBatches.findFirst({
        where: eq(generationBatches.id, otherUserBatchCreated.id),
      });
      expect(otherUserBatchStillExists).toBeDefined(); // Should not be deleted
    });
  });

  describe('External service integration', () => {
    it('should call FileService with correct parameters', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: { imageUrls: ['test-image.jpg'] },
        })
        .returning();

      await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(testTopic.id);

      expect(mockGetFullFileUrl).toHaveBeenCalledWith('test-image.jpg');
      expect(mockGetFullFileUrl).toHaveBeenCalledTimes(1);
    });

    it('should call GenerationModel.transformGeneration for each generation', async () => {
      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({ ...testBatch, userId })
        .returning();

      // Create multiple generations
      await serverDB.insert(generations).values([
        { ...testGeneration, id: 'gen1', generationBatchId: createdBatch.id },
        { ...testGeneration, id: 'gen2', generationBatchId: createdBatch.id },
      ]);

      await generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(testTopic.id);

      expect(mockTransformGeneration).toHaveBeenCalledTimes(2);
    });

    it('should handle FileService errors gracefully', async () => {
      mockGetFullFileUrl.mockRejectedValue(new Error('FileService error'));

      const [createdBatch] = await serverDB
        .insert(generationBatches)
        .values({
          ...testBatch,
          userId,
          config: { imageUrls: ['failing-image.jpg'] },
        })
        .returning();

      await expect(
        generationBatchModel.queryGenerationBatchesByTopicIdWithGenerations(testTopic.id),
      ).rejects.toThrow('FileService error');
    });
  });
});
