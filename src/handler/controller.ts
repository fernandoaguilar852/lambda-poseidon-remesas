import { crearRemesaSchema, cumplidoRemesaSchema, editarRemesaSchema, filtrosRemesaSchema, RemesaService } from '@poseidon/core';
import { AnulacionService, anularSchema } from '@poseidon/core';
import { aceptado, body, creado, idParam, ok, paginado, query, usuarioId } from '../api/shared/controller.js';
import type { Route, RouteContext } from '../api/shared/handler.js';

const servicio = async (c: RouteContext) => new RemesaService(c.repos, usuarioId(c));

export const routes: Route[] = [
  { method: 'GET', path: '/v1/remesas', rol: 'consulta', handle: async (c) => paginado(await (await servicio(c)).listar(query(c, filtrosRemesaSchema))) },
  { method: 'POST', path: '/v1/remesas', rol: 'despachador', idempotent: true, handle: async (c) => creado(await (await servicio(c)).crear(body(c, crearRemesaSchema))) },
  { method: 'GET', path: '/v1/remesas/{id}', rol: 'consulta', handle: async (c) => ok(await (await servicio(c)).obtener(idParam(c))) },
  { method: 'PUT', path: '/v1/remesas/{id}', rol: 'despachador', handle: async (c) => ok(await (await servicio(c)).editar(idParam(c), body(c, editarRemesaSchema))) },
  { method: 'POST', path: '/v1/remesas/{id}/radicar', rol: 'despachador', idempotent: true, handle: async (c) => aceptado(await (await servicio(c)).radicar(idParam(c))) },
  { method: 'POST', path: '/v1/remesas/{id}/cumplido', rol: 'despachador', idempotent: true, handle: async (c) => aceptado(await (await servicio(c)).cumplir(idParam(c), body(c, cumplidoRemesaSchema))) },
  { method: 'POST', path: '/v1/remesas/{id}/anular', rol: 'admin', idempotent: true, handle: async (c) => aceptado(await new AnulacionService(c.repos, usuarioId(c)).remesa(idParam(c), body(c, anularSchema))) },
];
