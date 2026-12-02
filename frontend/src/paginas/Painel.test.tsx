import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Painel } from './Painel'
import type { PainelDoMes } from '../servicos/painel'

// Valores fictícios das specs 019 e 024, exatamente como a API devolve: nada é calculado na tela.
const consultar = vi.hoisted(() => vi.fn())
vi.mock('../servicos/painel', () => ({ consultarPainel: consultar }))

const outubro: PainelDoMes = {
  mes: '2026-10', rascunhos: 1, enviados: 5, aguardando: 1, recusados: 1, vencidos: 1,
  aprovados: { quantidade: 2, valor: '6960.00', lucro: '2928.90', percentualDoPreco: '42.08', soAprovados: 1, emProducao: 1, entregues: 0 },
  taxaDeAprovacao: '40.00',
  meta: { meta: '10000.00', aprovado: '6960.00', percentual: '69.60', falta: '3040.00', atingida: false },
  cobranca: {
    maoDeObra: '1490.00', percentualDoPreco: '21.41', valorMedioDaHora: '55.00', valorMedioDaHoraNoMesAnterior: '50.00',
    variacaoDaHora: { percentual: '10.00', tendencia: 'subindo' },
  },
  precos: [
    { materialId: 'a', nome: 'MDF BRANCO', usos: 5, custoAtual: '313.0900', custoAnterior: '289.9000', variacao: { percentual: '8.00', tendencia: 'subindo' } },
    { materialId: 'b', nome: 'FITA DE BORDA', usos: 1, custoAtual: '10.0000', custoAnterior: '10.0000', variacao: { percentual: '0.00', tendencia: 'estavel' } },
    { materialId: 'c', nome: 'COLA', usos: 2, custoAtual: '45.0000', custoAnterior: '50.0000', variacao: { percentual: '-10.00', tendencia: 'caindo' } },
  ],
}

const mostrar = () => render(<MemoryRouter><Painel /></MemoryRouter>)

describe('Painel do mês (RF47, RF48 e RF60 a RF63)', () => {
  afterEach(() => { cleanup(); consultar.mockReset() })

  it('mostra aprovação, o que entrou e as linhas por situação, com os valores da API', async () => {
    consultar.mockResolvedValue(outubro)
    mostrar()
    await waitFor(() => expect(screen.getByText(/orçamentos enviados foram aprovados/)).toBeTruthy())

    expect(screen.getByText(/orçamentos enviados foram aprovados/).textContent).toBe('2 de 5 orçamentos enviados foram aprovados (40,00%).')
    const linhas = screen.getAllByRole('term').map((t) => `${t.textContent} ${t.nextElementSibling?.textContent}`)
    // Os grupos não se misturam: os seis primeiros somam os enviados (1+1+0+1+1+1 = 5) e rascunho fica de fora.
    // Depois vêm os números dos cards "O que entrou" e "Mão de obra".
    expect(linhas).toEqual([
      'Somente aprovados 1', 'Aprovados e em produção 1', 'Aprovados e entregues 0',
      'Esperando resposta 1', 'Recusados 1', 'Vencidos sem resposta 1', 'Rascunhos (não enviados) 1',
      'Aprovado R$ 6.960,00', 'Lucro R$ 2.928,90',
      'Serviço total no mês R$ 1.490,00', 'Valor médio da hora R$ 55,00',
    ])
    expect(screen.getByText(/outubro de 2026/)).toBeTruthy()
  })

  it('meta: mostra o quanto foi aprovado e quanto falta; batida, diz que bateu; sem meta, convida a definir', async () => {
    consultar.mockResolvedValue(outubro)
    mostrar()
    await waitFor(() => expect(screen.getByText(/Sua meta de vendas é/)).toBeTruthy())
    expect(screen.getByText(/Sua meta de vendas é/).textContent).toBe('Sua meta de vendas é R$ 10.000,00. Você fechou R$ 6.960,00 em orçamentos aprovados (69,60%). Faltam R$ 3.040,00.')
    expect(screen.getByText(/Soma os orçamentos aprovados emitidos neste mês\./)).toBeTruthy()
    cleanup()

    consultar.mockResolvedValue({ ...outubro, meta: { meta: '4000.00', aprovado: '6960.00', percentual: '174.00', falta: '0.00', atingida: true } })
    mostrar()
    await waitFor(() => expect(screen.getByText(/Meta batida!/)).toBeTruthy())
    cleanup()

    consultar.mockResolvedValue({ ...outubro, meta: null })
    mostrar()
    await waitFor(() => expect(screen.getByRole('link', { name: 'Minha marcenaria' }).getAttribute('href')).toBe('/minha-marcenaria'))
  })

  it('mão de obra: soma, participação no preço e variação da hora contra o mês anterior', async () => {
    consultar.mockResolvedValue(outubro)
    mostrar()
    await waitFor(() => expect(screen.getByText('Mão de obra', { selector: 'h2' })).toBeTruthy())
    expect(screen.getByText('Valor médio da hora').nextElementSibling?.textContent).toBe('R$ 55,00')
    const selo = screen.getByText((texto) => texto.startsWith('subiu 10,00%'))
    expect(selo.textContent).toBe('subiu 10,00% (era R$ 50,00)')
    expect(selo.className).toContain('subindo')
  })

  it('sem serviço por hora no mês, avisa em vez de mostrar valor da hora', async () => {
    consultar.mockResolvedValue({ ...outubro, cobranca: { ...outubro.cobranca, valorMedioDaHora: null, variacaoDaHora: null } })
    mostrar()
    await waitFor(() => expect(screen.getByText(/Nenhum serviço cobrado por hora/)).toBeTruthy())
  })

  it('sem orçamento aprovado no mês, a mão de obra avisa em vez de mostrar R$ 0,00', async () => {
    consultar.mockResolvedValue({
      ...outubro, aprovados: { ...outubro.aprovados, quantidade: 0, soAprovados: 0, emProducao: 0 },
      cobranca: { maoDeObra: '0.00', percentualDoPreco: null, valorMedioDaHora: null, valorMedioDaHoraNoMesAnterior: null, variacaoDaHora: null },
    })
    mostrar()
    await waitFor(() => expect(screen.getAllByText(/Nenhum orçamento aprovado neste mês ainda/).length).toBe(2))
  })

  it('preços dos materiais: subindo, estável e caindo, com os valores de antes e de agora', async () => {
    consultar.mockResolvedValue(outubro)
    mostrar()
    await waitFor(() => expect(screen.getByText(/MDF BRANCO/)).toBeTruthy())
    const linhas = screen.getAllByRole('row').slice(1).map((tr) => Array.from(tr.children).map((c) => c.textContent))
    expect(linhas).toEqual([
      ['MDF BRANCO', '5 orçamentos', 'R$ 289,90', 'R$ 313,09', 'Subindo 8,00%'],
      ['FITA DE BORDA', '1 orçamento', 'R$ 10,00', 'R$ 10,00', 'Estável'],
      ['COLA', '2 orçamentos', 'R$ 50,00', 'R$ 45,00', 'Caindo 10,00%'],
    ])
  })

  it('mês sem envios: avisa que não há orçamento enviado e cita os rascunhos', async () => {
    consultar.mockResolvedValue({
      ...outubro, enviados: 0, aguardando: 0, recusados: 0, vencidos: 0, rascunhos: 2, taxaDeAprovacao: null, precos: [],
      aprovados: { quantidade: 0, valor: '0.00', lucro: '0.00', percentualDoPreco: null, soAprovados: 0, emProducao: 0, entregues: 0 },
    })
    mostrar()
    await waitFor(() => expect(screen.getByText(/Nenhum orçamento enviado neste mês/)).toBeTruthy())
    expect(screen.getByText(/Você tem 2 em rascunho/)).toBeTruthy()
    expect(screen.queryByText(/foram aprovados/)).toBeNull()
  })

  it('mostra o erro da API em vez de números', async () => {
    consultar.mockRejectedValue(new Error('Informe o mês no formato AAAA-MM'))
    mostrar()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Informe o mês no formato AAAA-MM'))
  })
})
