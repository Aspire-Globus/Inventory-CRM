import {HttpError} from '../utils/http.js';

export const DEPARTMENT_REQUEST_TYPES=['New inventory','Replacement','Repair','Additional quantity','Other'];
export const STOCK_REQUEST_TYPES=['New inventory','Low stock'];
export const REQUEST_TYPES=[...new Set([...DEPARTMENT_REQUEST_TYPES,...STOCK_REQUEST_TYPES])];
export const isStockRequester=user=>user?.role==='Staff';
export const requestTypesFor=user=>user?.role==='Admin'?[]:isStockRequester(user)?STOCK_REQUEST_TYPES:DEPARTMENT_REQUEST_TYPES;
export function stockAvailable(item) {
  return Number(item.totalQuantity||0)-Number(item.assignedQuantity||0)-Number(item.outOfServiceQuantity||0);
}
export function stockCatalogItem(item) {
  const {_id,name,category,subCategory,model}=item;
  return {_id,name,category,subCategory,model,availableQuantity:stockAvailable(item),totalQuantity:item.totalQuantity||0};
}
const requiredText=(value,max,message)=>{
  if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw new HttpError(400,message);
  return value.trim();
};
// All stock fields are derived on the server. Never use a client-supplied
// department, assignment, stock level, audience or inventory item name for restock.
export function stockTicketFields(body,item) {
  if(!STOCK_REQUEST_TYPES.includes(body.type))throw new HttpError(400,'Select New inventory or Low stock');
  const quantity=Number(body.quantity);
  if(!Number.isInteger(quantity)||quantity<1||quantity>100)throw new HttpError(400,'Enter a quantity from 1 to 100');
  const common={requestKind:'stock',departmentName:'Inventory stock',type:body.type,quantity,description:requiredText(body.description,3000,'Enter a reason for this inventory request')};
  if(body.type==='Low stock'){
    if(!item||item.status!=='Active'||String(item._id)!==body.itemId)throw new HttpError(400,'Select an active inventory item');
    return {...common,inventoryItem:item._id,itemName:item.name,category:item.category,availableAtRequest:stockAvailable(item),totalAtRequest:item.totalQuantity||0};
  }
  if(body.categoryMode!==undefined&&!['existing','new'].includes(body.categoryMode))throw new HttpError(400,'Select a valid category option');
  const newCategory=body.categoryMode==='new';
  const category=requiredText(body.category,200,newCategory?'Enter a new category name':'Select an inventory category');
  return {...common,itemName:requiredText(body.itemName,200,'Enter an inventory item name'),category,...(newCategory?{categoryRequested:true}:{})};
}

// A requested category is ticket information only; never create a Category here.
export function validateStockCategory(fields,categoryExists) {
  if(fields.type!=='New inventory')return;
  if(categoryExists){delete fields.categoryRequested;return;}
  if(!fields.categoryRequested)throw new HttpError(400,'Select an existing category or request a new category');
}
