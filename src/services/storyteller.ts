import { lambdaClient } from '@/libs/trpc/client';

type Api = typeof lambdaClient.storyteller;
type Input<K extends keyof Api> = Api[K] extends { mutate: (input: infer I, ...rest: any[]) => any }
  ? I
  : never;

class StorytellerService {
  getConfig = () => lambdaClient.storyteller.config.query();
  listProjects = () => lambdaClient.storyteller.list.query();
  getProject = (id: string) => lambdaClient.storyteller.get.query({ id });
  removeProject = (id: string) => lambdaClient.storyteller.remove.mutate({ id });
  saveProject = (project: Input<'save'>['project']) =>
    lambdaClient.storyteller.save.mutate({ project });

  describe = (input: Input<'describe'>) => lambdaClient.storyteller.describe.mutate(input);
  direct = (input: Input<'direct'>) => lambdaClient.storyteller.direct.mutate(input);
  revise = (input: Input<'revise'>) => lambdaClient.storyteller.revise.mutate(input);
  judge = (input: Input<'judge'>) => lambdaClient.storyteller.judge.mutate(input);
  drawFrame = (input: Input<'drawFrame'>) => lambdaClient.storyteller.drawFrame.mutate(input);
  drawEndCard = (input: Input<'drawEndCard'>) => lambdaClient.storyteller.drawEndCard.mutate(input);
  route = (prompt: string) => lambdaClient.storyteller.route.mutate({ prompt });
  checkTake = (input: Input<'checkTake'>) => lambdaClient.storyteller.checkTake.mutate(input);
  transcribe = (voiceUrl: string) => lambdaClient.storyteller.transcribe.mutate({ voiceUrl });
  finish = (input: Input<'finish'>) => lambdaClient.storyteller.finish.mutate(input);
}

export const storytellerService = new StorytellerService();
