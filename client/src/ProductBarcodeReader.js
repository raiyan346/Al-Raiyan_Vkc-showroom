/*!
 * UPC-E parity decoding adapted from ZXing (Copyright 2008 ZXing authors).
 * SPDX-License-Identifier: Apache-2.0
 * License: /licenses/zxing-Apache-2.0.txt
 * Reference: https://github.com/zxing/zxing/blob/master/core/src/main/java/com/google/zxing/oned/UPCEReader.java
 */
import MultiFormatOneDReader from '@zxing/library/esm/core/oned/MultiFormatOneDReader';
import UPCEANReader from '@zxing/library/esm/core/oned/UPCEANReader';
import {BarcodeFormat,NotFoundException,Result,ResultPoint} from '@zxing/library';
import {validateBarcode} from '@alraiyan/core';

const parityPatterns=[
 [0x38,0x34,0x32,0x31,0x2C,0x26,0x23,0x2A,0x29,0x25],
 [0x07,0x0B,0x0D,0x0E,0x13,0x19,0x1C,0x15,0x16,0x1A],
];

export default class ProductBarcodeReader extends MultiFormatOneDReader{
 decodeRow(rowNumber,row,hints){
  try{return super.decodeRow(rowNumber,row,hints);}catch{}
  // The installed ZXing UPC-E reader returns the wrong decodeMiddle shape
  // and validates compressed digits with the EAN checksum. Handle that one
  // format here while retaining ZXing's row search and other format readers.
  try{
   const start=UPCEANReader.findStartGuardPattern(row),counters=new Int32Array(4);
   let offset=start[1],digits='',parity=0;
   for(let index=0;index<6;index++){
    const match=UPCEANReader.decodeDigit(row,counters,offset,UPCEANReader.L_AND_G_PATTERNS);
    digits+=String(match%10);offset+=counters.reduce((sum,value)=>sum+value,0);
    if(match>=10)parity|=1<<(5-index);
   }
   let value='';
   for(let numberSystem=0;numberSystem<2;numberSystem++){
    const check=parityPatterns[numberSystem].indexOf(parity);
    if(check!==-1){value=String(numberSystem)+digits+String(check);break;}
   }
   if(!value)throw new NotFoundException();
   const end=UPCEANReader.findGuardPatternWithoutCounters(row,offset,true,Int32Array.from([1,1,1,1,1,1]));
   const quietEnd=end[1]+end[1]-end[0];
   if(quietEnd>=row.getSize()||!row.isRange(end[1],quietEnd,false))throw new NotFoundException();
   validateBarcode(value,'UPCE');
   return new Result(value,null,0,[new ResultPoint((start[0]+start[1])/2,rowNumber),new ResultPoint((end[0]+end[1])/2,rowNumber)],BarcodeFormat.UPC_E);
  }catch{throw new NotFoundException();}
 }
}
