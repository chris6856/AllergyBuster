import {httpClient} from '../src/services/http';
import {fetchExplanation} from '../src/services/explainService';

jest.mock('../src/services/http', () => ({httpClient: {post: jest.fn()}}));
const mockPost = httpClient.post as jest.Mock;

const finding = {
  id: 'h1',
  level: 'alert' as const,
  title: 'Listed under California Prop 65: 1,4-dioxane',
  detail: 'Listed as known to cause cancer.',
  source: {name: 'OEHHA Prop 65 list', date: '2026-07-31T00:00:00Z'},
};

describe('fetchExplanation', () => {
  beforeEach(() => mockPost.mockReset());

  it('sends only the finding text and source', async () => {
    mockPost.mockResolvedValue({data: {text: ' California lists this as a cancer chemical. '}});
    expect(await fetchExplanation(finding)).toBe('California lists this as a cancer chemical.');
    expect(mockPost.mock.calls[0][1]).toEqual({
      title: 'Listed under California Prop 65: 1,4-dioxane',
      detail: 'Listed as known to cause cancer.',
      source: 'OEHHA Prop 65 list',
      sourceDate: '2026-07-31',
    });
  });

  it('returns null when the Worker had no grounded summary', async () => {
    mockPost.mockResolvedValue({data: {text: null}});
    expect(await fetchExplanation(finding)).toBeNull();
  });
});
