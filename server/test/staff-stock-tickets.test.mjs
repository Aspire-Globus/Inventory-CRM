import test from 'node:test';
import assert from 'node:assert/strict';
import {requestTypesFor,stockAvailable,stockCatalogItem,stockTicketFields,validateStockCategory} from '../src/services/stockTickets.js';
import {ticketScope,ticketNotificationScope,canManageTicket,canTicket,ticketSettingsForAdminSave} from '../src/services/ticketAccess.js';
import {unreadTicketAlerts} from '../src/services/ticketReadState.js';

const staff={role:'Staff',_id:'staff'};
const manager={role:'Manager',_id:'manager',departmentIds:['IT']};
const admin={role:'Admin',_id:'admin'};
const it={...staff,_id:'it',designation:'IT',...ticketSettingsForAdminSave('IT',true)};
const base={type:'New inventory',itemName:' Logitech Mouse ',category:'Mouse',quantity:'10',description:' Need backup units '};
const item={_id:'item',name:'Dell keyboard',category:'Keyboard',status:'Active',totalQuantity:20,assignedQuantity:16,outOfServiceQuantity:3,unitPrice:999};
const restock={type:'Low stock',quantity:'5',itemId:'item',description:'Stock running low'};

test('staff raise stock requests only; manager retains existing request choices; admin cannot raise',()=>{
 assert.deepEqual(requestTypesFor(staff),['New inventory','Low stock']);
 assert.deepEqual(requestTypesFor(it),requestTypesFor(staff));
 assert.deepEqual(requestTypesFor(manager),['New inventory','Replacement','Repair','Additional quantity','Other']);
 assert.deepEqual(requestTypesFor(admin),[]);
});
test('staff new inventory requests do not have an employee, assignment, serial or department',()=>{
 const fields=stockTicketFields({...base,requestKind:'department',department:'forged',employee:'forged',serialNumber:'x',assignment:'forged',createdBy:'forged',status:'Approved'});
 assert.deepEqual(fields,{requestKind:'stock',departmentName:'Inventory stock',type:'New inventory',quantity:10,description:'Need backup units',itemName:'Logitech Mouse',category:'Mouse'});
});
test('low-stock quantity and catalog data come from inventory, not the client',()=>{
 const fields=stockTicketFields({...restock,itemName:'forged',category:'forged',availableAtRequest:99,totalAtRequest:999},item);
 assert.deepEqual(fields,{requestKind:'stock',departmentName:'Inventory stock',type:'Low stock',quantity:5,description:'Stock running low',inventoryItem:'item',itemName:'Dell keyboard',category:'Keyboard',availableAtRequest:1,totalAtRequest:20});
 assert.equal(stockAvailable({...item,outOfServiceQuantity:undefined}),4);
 assert.equal(stockCatalogItem(item).availableQuantity,1);
 assert.equal(stockCatalogItem(item).unitPrice,undefined);
});
test('invalid stock request types, quantities and item references are rejected',()=>{
 for(const form of [{...base,type:'Repair'},{...base,quantity:'0'},{...base,quantity:'1.5'},{...base,quantity:'101'},{...base,itemName:''},{...base,category:''},{...base,description:''}])assert.throws(()=>stockTicketFields(form),{status:400});
 for(const candidate of [null,{...item,status:'Inactive'},{...item,_id:'other'}])assert.throws(()=>stockTicketFields(restock,candidate),{status:400});
});
test('only administrator can change stock request status; IT can still handle department tickets',()=>{
 const stock={requestKind:'stock',createdBy:'it'},dept={requestKind:'department'};
 assert.equal(canManageTicket(admin,stock),true);
 for(const u of [staff,manager,it])assert.equal(canManageTicket(u,stock),false);
 assert.equal(canManageTicket(it,dept),true);
 assert.equal(canManageTicket(it,{}),true);
 assert.equal(canTicket({...staff,ticketPermissions:[]},'ticketsRaise'),false);
});
test('stock tickets and notifications are restricted to their requester and administrators',()=>{
 assert.deepEqual(ticketScope(admin),{});
 assert.deepEqual(ticketScope(staff),{createdBy:'staff'});
 assert.deepEqual(ticketScope(manager),{department:{$in:['IT']}});
 assert.deepEqual(ticketScope(it),{$nor:[{requestKind:'stock',createdBy:{$ne:'it'}}]});
 assert.deepEqual(ticketNotificationScope(admin),{entity:'Ticket'});
 assert.deepEqual(ticketNotificationScope(staff),{entity:'Ticket','meta.requesterId':'staff'});
 assert.deepEqual(ticketNotificationScope(it),{entity:'Ticket',$nor:[{'meta.requestKind':'stock','meta.requesterId':{$ne:'it'}}]});
 assert.deepEqual(unreadTicketAlerts(it).$and[0],ticketNotificationScope(it));
});

test('new category requests can be submitted without adding to the inventory catalog',()=>{
 const fields=stockTicketFields({...base,categoryMode:'new',category:'  Conference speaker  '});
 assert.equal(fields.category,'Conference speaker');
 assert.equal(fields.categoryRequested,true);
 assert.doesNotThrow(()=>validateStockCategory(fields,null));
 assert.equal(fields.categoryRequested,true);
});
test('existing category mode refuses nonexistent names, and an already existing requested category is canonical',()=>{
 assert.throws(()=>validateStockCategory(stockTicketFields({...base,categoryMode:'existing'}),false),{status:400});
 const fields=stockTicketFields({...base,categoryMode:'new'});
 validateStockCategory(fields,{_id:'existing'});
 assert.equal(fields.categoryRequested,undefined);
 assert.equal(fields.category,'Mouse');
});
test('new category requests must have a valid nonempty bounded name, and cannot affect low stock tickets',()=>{
 for(const category of ['','   ','a'.repeat(201),['one','two']])assert.throws(()=>stockTicketFields({...base,categoryMode:'new',category}),{status:400});
 assert.throws(()=>stockTicketFields({...base,categoryMode:'invalid'}),{status:400});
 const fields=stockTicketFields({...restock,categoryMode:'new',category:'forged'},item);
 assert.equal(fields.category,'Keyboard');
 assert.equal(fields.categoryRequested,undefined);
});
