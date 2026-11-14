/** Invalida respostas pendentes ao trocar a consulta, limpar ou fechar a busca. */
export class LatestRequest {
  private generation = 0;

  invalidate = (): void => { this.generation++; };

  async run<T>(load: () => Promise<T>, receive: (value: T) => void, fail: (error: unknown) => void): Promise<void> {
    const generation = ++this.generation;
    try {
      const value = await load();
      if (generation === this.generation) receive(value);
    } catch (error) {
      if (generation === this.generation) fail(error);
    }
  }
}
